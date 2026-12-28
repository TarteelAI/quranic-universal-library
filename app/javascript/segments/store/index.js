import {
  createStore,
  createLogger
} from "vuex";

import {findSegment, findVerseSegment} from "../helper/findSegment";
import LocalStore from "../../utils/LocalStore";
import {playAyah} from "../helper/audio";
import {divideSegmentTime, hasTiming} from "../helper/segmentTime";
import {readPlayRange, writePlayRange} from "../helper/playRangeUrl";

const debug = process.env.NODE_ENV !== "production";

// Distinct colors for compare sources. The default (api/current) segments keep
// their own green highlight, so green is intentionally not in this palette.
const COMPARE_COLORS = ["#2563eb", "#dc2626", "#9333ea", "#ea580c", "#0d9488", "#db2777", "#ca8a04", "#4f46e5"];

const localStore = new LocalStore();

const LETTER_BATCH_SIZE = 10;
const LETTER_PREFETCH_LOOKAHEAD = 2;

function letterBatchStart(verse) {
  return Math.floor((verse - 1) / LETTER_BATCH_SIZE) * LETTER_BATCH_SIZE + 1;
}

// In-flight letter-batch requests; loadingLetters stays on until all resolve so
// the indicator does not flicker off while a concurrent batch is still loading.
let pendingLetterRequests = 0;

function clampVerse(verse, versesCount) {
  const number = Number(verse) || 1;
  if (number < 1) return 1;
  if (versesCount && number > versesCount) return versesCount;
  return number;
}

// Insert placeholders for missing words in sequence, keeping repeated runs intact.
function fillMissingWords(rawSegments, lastWord) {
  const filled = [];
  let previousWord = 0;

  (rawSegments || []).forEach((segment) => {
    const wordPosition = segment[0];

    for (var missing = previousWord + 1; missing < wordPosition; missing++) {
      filled.push([missing]);
    }

    filled.push(segment);
    previousWord = wordPosition;
  });

  for (var trailing = previousWord + 1; trailing <= lastWord; trailing++) {
    filled.push([trailing]);
  }

  return filled;
}

// Stable, type-tolerant projection of segments for comparing two versions
// (edited values arrive as strings, saved values as numbers).
function normalizeForCompare(segments) {
  return JSON.stringify((segments || []).map((segment) => {
    const num = (value) => (value === undefined || value === null || value === '') ? null : Number(value);
    return [num(segment[0]), num(segment[1]), num(segment[2]), !!(segment[3] && segment[3].waqaf)];
  }));
}

function compareSegmentsFromResponse(responseSegments, audioType) {
  const result = {};
  if (!responseSegments) return result;

  Object.keys(responseSegments).forEach((verseKey) => {
    const entry = responseSegments[verseKey];
    const segments = entry && entry.segments;
    if (!segments || !segments.length) return;

    const key = audioType === 'ayah' ? verseKey : Number(verseKey.split(':')[1]);
    result[key] = segments;
  });

  return result;
}

// Mark segments as unsaved whenever a user driven mutation edits them. LOAD_AYAH
// rebuilds the segments directly (not through these mutations) so navigation
// does not falsely flag the freshly loaded ayah as dirty.
const SEGMENT_EDIT_MUTATIONS = [
  "TRACK_SEG_START",
  "TRACK_SEG_END",
  "TRACK_SEG_WAQAF",
  "SET_SEG_WORD_NUMBER",
  "INSERT_REPEAT_SEG_AFTER",
  "REMOVE_SEGMENT",
  "INSERT_SEG_AFTER",
  "SPLIT_SEGMENT_TIME",
  "FILL_SEGMENT_TIME",
  "ADJUST_SEG_TIME",
  "APPLY_GAP_FIX",
  "DRAG_SEG_BOUNDARY",
  "CLEAR_SEGMENTS",
  "RELOAD_SEGMENTS",
];

// Mutations that change the working segments and should re-trigger auto-save,
// including undo/redo (which themselves mark the ayah unsaved again).
const AUTO_SAVE_TRIGGER_MUTATIONS = [
  ...SEGMENT_EDIT_MUTATIONS,
  "UNDO_SEGMENTS",
  "REDO_SEGMENTS",
];

const AUTO_SAVE_DEBOUNCE_MS = 800;

const trackUnsavedSegments = (store) => {
  let autoSaveTimer = null;

  // When auto-save is on, persist the ayah shortly after the last edit. The
  // debounce coalesces rapid edits (time tracking, +/- nudges) into one save,
  // and we wait out any in-flight save before firing again.
  const scheduleAutoSave = () => {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => {
      const state = store.state;
      if (!state.autoSaveSegments || !state.segmentsUnsaved || state.segmentLocked || !state.currentVerseKey) return;
      if (state.saving) {
        scheduleAutoSave();
        return;
      }
      store.dispatch("SAVE_AYAH_SEGMENTS", { keepHistory: true });
    }, AUTO_SAVE_DEBOUNCE_MS);
  };

  store.subscribe((mutation, state) => {
    if (SEGMENT_EDIT_MUTATIONS.includes(mutation.type)) {
      state.segmentsUnsaved = true;

      if (state.verseSegment) {
        state.undoStack.push(JSON.parse(JSON.stringify(state.verseSegment.segments)));
        if (state.undoStack.length > 100) state.undoStack.splice(1, 1);
        state.redoStack = [];
      }
    }

    const editedWhileAutoSaving = state.autoSaveSegments && AUTO_SAVE_TRIGGER_MUTATIONS.includes(mutation.type);
    const justEnabledWithChanges = mutation.type === "SET_AUTO_SAVE_SEGMENTS" && state.autoSaveSegments && state.segmentsUnsaved;

    if (editedWhileAutoSaving || justEnabledWithChanges) {
      scheduleAutoSave();
    }
  });
};

const store = createStore({
  state() {
    return {
      chapter: 0,
      versesCount: 0,
      currentVerseNumber: 1,
      currentVerseKey: null,
      currentWord: 1,
      wordsText: [],
      verseSegment: null,
      compareSources: [],
      compareActiveWords: {},
      compareSourceSeq: 0,
      compareRecitations: [],
      compareParam: '',
      compareLoadingRecitations: [],
      verseOriginalSegment: null,
      recitation: null,
      segments: {},
      originalSegments: {},
      audioSrc: null,
      fromFile: false,
      quranicAudioUrl: null,
      publishedAudioUrl: null,
      localAudio: null,
      alert: null,
      currentTimestamp: 0,
      currentAyahTimeFrom: 0,
      currentAyahTimeTo: 0,
      stepDuration: 2,
      segmentChanged: false,
      isLooingAyah: false,
      isLooingWord: false,
      wordLoopTime: -1,
      loopingWord: null,
      playingWord: null,
      playingWordEnd: null,
      playingCompareEnd: null,
      playRangeStart: null,
      playRangeEnd: null,
      playingRangeEnd: null,

      // Options
      showSegments: true,
      showTimeline: false,
      showWaveform: false,
      showLetters: false,
      autoScroll: true,
      playing: false,
      playbackSpeed: 1,
      autoSave: false,
      autoSaveSegments: false,
      segmentsUnsaved: false,
      segmentsSaved: false,
      saving: false,
      loadingSegments: false,
      loadingLetters: false,
      loadedLetterBatches: [],
      loadedSegments: [],
      undoStack: [],
      redoStack: [],
      editMode: false,
      lockAyah: false, // stop playing next ayah
      segmentLocked: false,
      audioType: 'chapter', //or ayah
      compareSegment: false,
      segmentsUrl: 'surah_audio_files',
      autoPlay: false,
      disableHotkeys: false,

      repeatGroups: [], // only need for recitation 168
      isManualAyahChange: false
    };
  },
  getters: {},
  mutations: {
    SETUP(state, payload) {
      state.chapter = payload.chapter;
      state.versesCount = Number(payload.versesCount) || 0;
      state.currentVerseNumber = clampVerse(payload.verse, state.versesCount);
      state.currentVerseKey = `${state.chapter}:${state.currentVerseNumber}`;
      state.recitation = payload.recitation;
      state.compareSegment = !!payload.compareSegment
      state.audioType = payload.audioType || 'chapter';
      state.segmentLocked = payload.segmentLocked == 'true';
      state.segmentsUrl = payload.segmentsUrl || "surah_audio_files";
      state.autoPlay = payload.autoPlay === 'true';

      state.compareParam = payload.compareParam || '';
      try {
        state.compareRecitations = payload.recitationsList ? JSON.parse(payload.recitationsList) : [];
      } catch (error) {
        state.compareRecitations = [];
      }

      const playRange = readPlayRange();
      state.playRangeStart = playRange.start;
      state.playRangeEnd = playRange.end;
    },
    SET_PLAYBACK_SPEED(state, payload) {
      state.playbackSpeed = payload.value;
    },
    SET_STEP_DURATION(state, payload) {
      state.stepDuration = Number(payload.value);
    },
    SET_ALERT(state, payload) {
      state.alert = payload.text;
    },
    // Stop bounded playback (word / compare / range preview) the instant the
    // media clock passes its end. Driven by Verse's rAF loop so the stop is
    // frame-accurate (~16ms) instead of waiting on the coarse `timeupdate`
    // event, which can lag far enough behind — especially while the rAF loop is
    // running — to let playback overrun the range by seconds.
    STOP_AT_PLAYBACK_BOUNDARY(state, payload) {
      if (!player) return;
      const time = payload.time;

      if (state.playingRangeEnd != null && time >= state.playingRangeEnd) {
        player.pause();
        state.playingRangeEnd = null;
        return;
      }

      if (state.playingCompareEnd != null && time >= state.playingCompareEnd) {
        player.pause();
        state.playingCompareEnd = null;
        return;
      }

      if (state.playingWord != null && time >= state.playingWordEnd) {
        player.pause();
        state.playingWord = null;
        state.playingWordEnd = null;
      }
    },
    SET_SEGMENTS(state, payload) {
      state.segments = payload.segments;
      state.originalSegments = JSON.parse(JSON.stringify(state.segments));
    },
    UPDATE_SEGMENTS(state, payload) {
      state.segments = {
        ...state.segments,
        ...payload.segments
      };
      state.originalSegments = JSON.parse(JSON.stringify(state.segments));
    },
    CLEAR_SEGMENTS(state) {
      state.verseSegment.segments = state.verseSegment.segments.map(segment => [segment[0]]);
    },
    RELOAD_SEGMENTS(state) {
      state.verseSegment.segments = state.originalSegments[state.currentVerseKey].segments;
    },
    ADD_COMPARE_SOURCE(state) {
      const color = COMPARE_COLORS[state.compareSources.length % COMPARE_COLORS.length];
      state.compareSourceSeq += 1;

      state.compareSources.push({
        id: state.compareSourceSeq,
        name: `Source ${state.compareSources.length + 1}`,
        color,
        text: '',
        error: false,
        segments: {},
      });
    },
    ADD_COMPARE_SOURCE_FROM_RECITATION(state, payload) {
      const color = COMPARE_COLORS[state.compareSources.length % COMPARE_COLORS.length];
      state.compareSourceSeq += 1;

      const match = state.compareRecitations.find((item) => Number(item.id) === Number(payload.recitationId));
      const name = match ? match.name : `Recitation ${payload.recitationId}`;

      state.compareSources.push({
        id: state.compareSourceSeq,
        recitationId: Number(payload.recitationId),
        name,
        color,
        text: '',
        error: false,
        segments: payload.segments,
      });
    },
    REMOVE_COMPARE_SOURCE(state, payload) {
      state.compareSources = state.compareSources.filter((source) => source.id !== payload.id);

      const active = { ...state.compareActiveWords };
      delete active[payload.id];
      state.compareActiveWords = active;
    },
    UPDATE_COMPARE_SOURCE(state, payload) {
      const source = state.compareSources.find((item) => item.id === payload.id);
      if (!source) return;

      source.text = payload.text;

      try {
        const data = payload.text.replace(/(\d+):/g, '"$1":').replace(/\s+/g, '');
        source.segments = data ? JSON.parse(data) : {};
        source.error = false;
      } catch (error) {
        source.error = true;
      }
    },
    SET_WORD(state, payload) {
      state.currentWord = Number(payload.word);
    },
    CHANGE_AYAH(state, payload) {
      let verse;

      if (payload.step) verse = state.currentVerseNumber + Number(payload.step);
      else verse = Number(payload.to);

      verse = clampVerse(verse, state.versesCount);

      state.isManualAyahChange = true;

      state.currentVerseNumber = verse;
      state.currentTimestamp = 0;
      state.currentWord = 1;

      this.dispatch("LOAD_AYAH", {
        verse,
        autoPlay: state.autoPlay
      });
    },
    TOGGLE_SEGMENTS(state) {
      state.showSegments = !state.showSegments;
    },
    TOGGLE_TIMELINE(state) {
      state.showTimeline = !state.showTimeline;
    },
    TOGGLE_AUTOSCROLL(state) {
      state.autoScroll = !state.autoScroll;
    },
    TOGGLE_WAVEFORM(state) {
      state.showWaveform = !state.showWaveform;
    },
    TOGGLE_LETTERS(state) {
      state.showLetters = !state.showLetters;
    },
    TOGGLE_HOTKEYS(state) {
      state.disableHotkeys = !state.disableHotkeys;
    },
    SET_AUDIO_SOURCE(state, payload) {
      state.audioSrc = payload.url;
      state.fromFile = payload.fromFile;
    },
    SET_PLAYING(state, payload) {
      state.playing = payload.value;
    },
    SET_SURAH_ENDED(state) {
      // Loop ayah normally rewinds from SET_TIMESTAMP once the clock passes
      // timestamp_to. For the last ayah that end sits a few ms before the end of
      // the file, and `timeupdate` only ticks every ~250 ms, so the clock can
      // jump from before timestamp_to straight to `ended`. Restart the ayah here
      // instead of stopping, otherwise the loop silently plays once.
      const from = Number(state.verseSegment?.timestamp_from);
      if (state.isLooingAyah && player && Number.isFinite(from)) {
        player.currentTime = from / 1000;
        state.currentTimestamp = from;
        playAyah();
        return;
      }

      state.playing = false;
    },
    SET_AYAH_ENDED(state) {
      if (state.isLooingAyah) {
        state.currentTimestamp = 0;
        state.currentWord = 1;
        playAyah();
        return
      }

      if (state.lockAyah) {
        if (!player?.paused) player?.pause()
      } else {
        this.dispatch("LOAD_AYAH", {
          verse: state.currentVerseNumber + 1,
          autoPlay: true
        });
      }
    },
    SEGMENT_START_CHANGED(state, payload) {
      if (!payload.value) return

      const val = Number(payload.value.toFixed());
      state.verseSegment.timestamp_from = val;
      state.currentAyahTimeFrom = val;
      state.segmentChanged = true;
    },
    SEGMENT_END_CHANGED(state, payload) {
      if (!payload.value) return
      const val = Number(payload.value.toFixed());

      state.verseSegment.timestamp_to = val;
      state.currentAyahTimeTo = val;
      state.segmentChanged = true;
    },
    TOGGLE_LOOP_WORD(state, payload) {
      state.isLooingWord = !state.isLooingWord;

      if (state.isLooingWord) {
        state.currentWord = Number(payload.word) + 1;
        state.loopingWord = Number(payload.word) + 1;

        player &&
        (player.currentTime =
          state.verseSegment.segments[Number(payload.word)][1] / 1000);
      } else {
        state.loopingWord = null;
      }
    },
    SET_PLAY_RANGE_START(state, payload) {
      const raw = payload.value;
      state.playRangeStart = (raw === "" || raw === null || raw === undefined) ? null : Number(raw);
      writePlayRange(state.playRangeStart, state.playRangeEnd);
    },
    SET_PLAY_RANGE_END(state, payload) {
      const raw = payload.value;
      state.playRangeEnd = (raw === "" || raw === null || raw === undefined) ? null : Number(raw);
      writePlayRange(state.playRangeStart, state.playRangeEnd);
    },
    PLAY_RANGE(state) {
      if (!state.audioSrc) {
        state.alert = "Load an audio file before playing a range.";
        return;
      }

      const start = Number(state.playRangeStart);
      const end = Number(state.playRangeEnd);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
        state.alert = "Enter a valid start and end time (end must be after start).";
        return;
      }

      state.isLooingWord = false;
      state.loopingWord = null;
      state.playingWord = null;
      state.playingWordEnd = null;
      state.playingCompareEnd = null;
      state.playingRangeEnd = end;

      if (player) {
        player.currentTime = start / 1000;
        playAyah();
      }
    },
    CLEAR_PLAY_RANGE(state) {
      state.playRangeStart = null;
      state.playRangeEnd = null;
      state.playingRangeEnd = null;
      writePlayRange(null, null);
    },
    PLAY_WORD(state, payload) {
      const { index } = payload;
      const segment = state.verseSegment.segments[index];
      if (!segment) return;

      const start = Number(segment[1]);
      const end = Number(segment[2]);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
        state.alert = "This word has no timing to play yet.";
        return;
      }

      state.isLooingWord = false;
      state.loopingWord = null;
      state.playingCompareEnd = null;
      state.playingWord = Number(index) + 1;
      state.playingWordEnd = end;
      state.currentWord = Number(index) + 1;

      if (player) {
        player.currentTime = start / 1000;
        playAyah();
      }
    },
    PLAY_COMPARE_SOURCE(state, payload) {
      const source = state.compareSources.find((item) => item.id === payload.id);
      if (!source) return;

      const compareKey = state.audioType == 'ayah' ? state.currentVerseKey : state.currentVerseNumber;
      const segments = source.segments && source.segments[compareKey];
      if (!segments || !segments.length) {
        state.alert = "This source has no timing for the current ayah.";
        return;
      }

      const start = Number(segments[0][1]);
      const end = Number(segments[segments.length - 1][2]);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
        state.alert = "This source has no valid timing to play.";
        return;
      }

      state.isLooingWord = false;
      state.loopingWord = null;
      state.playingWord = null;
      state.playingWordEnd = null;
      state.playingCompareEnd = end;

      if (player) {
        player.currentTime = start / 1000;
        playAyah();
      }
    },
    PLAY_COMPARE_WORD(state, payload) {
      const source = state.compareSources.find((item) => item.id === payload.id);
      if (!source) return;

      const compareKey = state.audioType == 'ayah' ? state.currentVerseKey : state.currentVerseNumber;
      const segments = source.segments && source.segments[compareKey];
      const word = Number(payload.word);
      const segment = segments && segments.find((seg) => Number(seg[0]) === word);
      if (!segment) {
        state.alert = "This source has no timing for this word.";
        return;
      }

      const start = Number(segment[1]);
      const end = Number(segment[2]);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
        state.alert = "This source has no valid timing for this word.";
        return;
      }

      state.isLooingWord = false;
      state.loopingWord = null;
      state.playingCompareEnd = null;
      state.playingWord = word;
      state.playingWordEnd = end;
      state.currentWord = word;

      if (player) {
        player.currentTime = start / 1000;
        playAyah();
      }
    },
    TOGGLE_LOOP_AYAH(state, payload) {
      state.isLooingAyah = !state.isLooingAyah;

      if (state.isLooingAyah) {
        state.alert = `Loop is enabled`;
      } else state.alert = `Loop is disabled`;

    },
    MARK_AYAH_START(state, payload) {
      const {
        verseSegment
      } = state;

      const val = Number(payload.value.toFixed())
      verseSegment.timestamp_from = val;
      state.currentAyahTimeFrom = val;
    },
    MARK_AYAH_END(state, payload) {
      const {
        verseSegment,
        segments,
        chapter,
        currentVerseNumber,
        autoSave,
        versesCount
      } = state;

      const val = Number(payload.value.toFixed())
      verseSegment.timestamp_to = val;
      state.currentAyahTimeTo = val;

      if (currentVerseNumber < versesCount) {
        // set start time of next segment
        segments[`${chapter}:${currentVerseNumber + 1}`].timestamp_from = val + 1;
      }

      if (autoSave) {
        this.dispatch("SAVE_AYAH_TIMESTAMP", {
          ayah: currentVerseNumber
        })
      }

      if (state.lockAyah) {
        if (!player?.paused) player?.pause()
      } else {
        this.dispatch("LOAD_AYAH", {
          verse: state.currentVerseNumber + 1,
        });
      }
    },
    SET_AUTO_SAVE(state, payload) {
      state.autoSave = payload.value;
    },
    SET_AUTO_SAVE_SEGMENTS(state, payload) {
      state.autoSaveSegments = payload.value;
    },
    SET_EDIT_MODE(state, payload) {
      state.editMode = payload.value;
    },
    SET_AYAH_LOCK(state, payload) {
      state.lockAyah = payload.value;
    },
    TRACK_SEG_START(state, payload) {
      const {
        verseSegment
      } = state;
      const {
        time,
        index
      } = payload;

      const segment = verseSegment.segments[index] || [];
      segment[1] = time;
      verseSegment.segments[index] = segment;
    },
    TRACK_SEG_END(state, payload) {
      const {
        verseSegment
      } = state;
      const {
        time,
        index
      } = payload;

      const segment = verseSegment.segments[index] || [];
      segment[2] = time;
      verseSegment.segments[index] = segment;
    },
    TRACK_SEG_WAQAF(state, payload) {
      const {
          verseSegment
      } = state;
      const {
          waqaf,
          index
      } = payload;
      const segment = verseSegment.segments[index] || [];
      if (!segment[3]) {
          segment[3] = {};
      }
      segment[3].waqaf = waqaf;
      verseSegment.segments[index] = segment;
    },
    SET_SEG_WORD_NUMBER(state, payload) {
      const {
        verseSegment
      } = state;
      const {
        index,
        word
      } = payload;

      verseSegment.segments[index][0] = word;
    },
    INSERT_REPEAT_SEG_AFTER(state, payload) {
      const {
        verseSegment,
        repeatGroups
      } = state;
      let lastRepeatWord = repeatGroups[repeatGroups.length - 1];
      let {word} = payload;

      if (!!lastRepeatWord) {
        lastRepeatWord--;
      } else {
        lastRepeatWord = 0;
      }

      var newSegments = [];

      for (var i = lastRepeatWord + 1; i < word; i++) {
        newSegments.push([i])
      }
      var index = verseSegment.segments.findIndex(segment => segment[0] > word);
      if (index == -1) index = verseSegment.segments.length + 1;

      index = index - 1;

      verseSegment.segments = [
        // segments before index
        ...verseSegment.segments.slice(0, index),
        // add new segment
        ...newSegments,
        // segments after index
        ...verseSegment.segments.slice(index),
      ]

      repeatGroups.push(word)
    },
    REMOVE_SEGMENT(state, payload) {
      const {
        verseSegment
      } = state;

      const {
        index
      } = payload;

      var segments = verseSegment.segments;
      segments.splice(index, 1);
      verseSegment.segments = segments;
    },
    INSERT_SEG_AFTER(state, payload) {
      const {
        verseSegment
      } = state;

      const {
        index,
        word
      } = payload;

      var newSegments = [
        [word]
      ];

      verseSegment.segments = [
        // segments before index
        ...verseSegment.segments.slice(0, index),
        // add new segment
        ...newSegments,
        // segments after index
        ...verseSegment.segments.slice(index),
      ]
    },
    ADJUST_SEG_TIME(state, payload) {
      const {
        index,
        field,
        delta
      } = payload;

      const segment = state.verseSegment.segments[index];
      if (!segment) return;

      const current = Number(segment[field]);
      const base = Number.isFinite(current) ? current : 0;
      const next = Math.max(0, base + delta);

      segment[field] = next;
      state.verseSegment.segments = [...state.verseSegment.segments];
    },
    UNDO_SEGMENTS(state) {
      if (state.undoStack.length <= 1) return;

      const current = state.undoStack.pop();
      state.redoStack.push(current);

      const previous = state.undoStack[state.undoStack.length - 1];
      state.verseSegment.segments = JSON.parse(JSON.stringify(previous));
      state.segmentsUnsaved = state.undoStack.length > 1;
    },
    REDO_SEGMENTS(state) {
      if (!state.redoStack.length) return;

      const next = state.redoStack.pop();
      state.undoStack.push(next);
      state.verseSegment.segments = JSON.parse(JSON.stringify(next));
      state.segmentsUnsaved = state.undoStack.length > 1;
    },
    FILL_SEGMENT_TIME(state, payload) {
      const { index } = payload;
      const segments = state.verseSegment.segments;
      const segment = segments[index];
      if (!segment) return;

      const present = (value) => value !== undefined && value !== null && value !== '';
      if (present(segment[1]) || present(segment[2])) return;

      const prev = segments[index - 1];
      const next = segments[index + 1];

      let start = (prev && present(prev[2])) ? Number(prev[2]) + 1 : Number(state.verseSegment.timestamp_from);
      let end = (next && present(next[1])) ? Number(next[1]) - 1 : Number(state.verseSegment.timestamp_to);

      if (!Number.isFinite(start)) start = 0;
      if (!Number.isFinite(end) || end < start) end = start;

      segment[1] = start;
      segment[2] = end;
      state.verseSegment.segments = [...state.verseSegment.segments];
    },
    DRAG_SEG_BOUNDARY(state, payload) {
      const segments = state.verseSegment.segments;

      payload.changes.forEach(({ index, start, end }) => {
        const segment = segments[index];
        if (!segment) return;

        segment[1] = start;
        segment[2] = end;
      });

      state.verseSegment.segments = [...segments];
    },
    APPLY_GAP_FIX(state, payload) {
      const { prevIndex, index, boundary } = payload;
      const segments = state.verseSegment.segments;
      if (!segments[prevIndex] || !segments[index]) return;

      segments[prevIndex][2] = boundary - 1;
      segments[index][1] = boundary;
      state.verseSegment.segments = [...segments];
    },
    SPLIT_SEGMENT_TIME(state, payload) {
      const {
        verseSegment,
        wordsText
      } = state;
      const {
        index
      } = payload;

      const segments = verseSegment.segments;
      const segment = segments[index];
      if (!segment) return;

      const startTime = Number(segment[1]);
      const endTime = Number(segment[2]);
      if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime) return;

      const group = [index];
      for (var i = index + 1; i < segments.length; i++) {
        if (hasTiming(segments[i])) break;
        group.push(i);
      }

      if (group.length === 1) return;

      const texts = group.map((segIndex) => wordsText[segments[segIndex][0] - 1] || '');
      const ranges = divideSegmentTime(startTime, endTime, texts);

      group.forEach((segIndex, position) => {
        segments[segIndex][1] = ranges[position][0];
        segments[segIndex][2] = ranges[position][1];
      });

      verseSegment.segments = [...segments];
    }
  },
  actions: {
    SAVE_AYAH_SEGMENTS({
                         state
                       }, payload = {}) {
      const isPlaying = !player?.paused
      if (isPlaying) player?.pause()
      state.saving = true;

      const {
        verseSegment,
        currentVerseKey,
        recitation,
        chapter,
        audioType,
        segmentsUrl
      } = state;


      var csrfTokenElement = document.querySelector('meta[name="csrf-token"]');
      var headers = {};
      if (csrfTokenElement) headers["X-CSRF-Token"] = csrfTokenElement.content;
      headers["Content-Type"] = "application/json"

      const params = {
        chapter_id: chapter,
        verse_key: currentVerseKey,
        segments: verseSegment.segments
      };

      const requestOptions = {
        method: 'post',
        headers: headers,
        body: JSON.stringify(params)
      };

      fetch(`/${segmentsUrl}/${recitation}/save_segments.json`, requestOptions).then(response => response.json()).then(json => {
        localStore.remove(`${audioType}-${recitation}-${currentVerseKey}`);

        this.commit("UPDATE_SEGMENTS", {
          segments: json.segments
        })
        state.segmentsUnsaved = false;
        state.segmentsSaved = true;
        state.saving = false;
        state.loadedSegments = JSON.parse(JSON.stringify(state.verseSegment.segments));

        // Auto-save fires on every edit, so keep the undo/redo history intact
        // for it; a manual save establishes a fresh baseline and resets history.
        if (!payload.keepHistory) {
          state.undoStack = [JSON.parse(JSON.stringify(state.verseSegment.segments))];
          state.redoStack = [];
        }
      }).catch(() => {
        // save in local store
        localStore.set(`${audioType}-${recitation}-${currentVerseKey}`, JSON.stringify(params));
        state.saving = false;
        state.alert = `Sorry, can't save segments. Please refresh the page and try again.`;
      });
    },
    SAVE_AYAH_TIMESTAMP({
                          state
                        }, payload) {
      const {
        verseSegment,
        currentVerseKey,
        recitation,
        chapter,
        segments,
        audioType
      } = state;

      if (audioType == 'ayah')
        return

      state.saving = true;

      var csrfTokenElement = document.querySelector('meta[name="csrf-token"]');
      var headers = {},
        attrs;
      if (csrfTokenElement) headers["X-CSRF-Token"] = csrfTokenElement.content;
      headers["Content-Type"] = "application/json"

      const requestOptions = {
        method: 'post',
        headers: headers
      };

      if (payload.ayah) {
        const key = `${chapter}:${payload.ayah}`;
        const segment = segments[key];

        attrs = {
          recitation_id: recitation,
          verse_key: key,
          from: segment.timestamp_from,
          to: segment.timestamp_to
        };
      } else {
        attrs = {
          recitation_id: recitation,
          verse_key: currentVerseKey,
          from: verseSegment.timestamp_from,
          to: verseSegment.timestamp_to
        };
      }

      fetch(`/surah_audio_files/${recitation}/save_segments.json?${$.param(attrs)}`, requestOptions).then(response => response.json()).then(json => {
        state.segmentChanged = false;
        this.commit("UPDATE_SEGMENTS", {
          segments: json.segments
        })
        state.saving = false;
      }).catch(() => {
        state.saving = false;
      });
    },
    // Persist a single ayah's boundary times (and optionally its word segments)
    // without round-tripping through UPDATE_SEGMENTS. That keeps state.verseSegment
    // pointing at the same object as state.segments[currentKey], which a merge would
    // break, and lets us save neighbour ayahs the reconcile logic just adjusted.
    async PERSIST_AYAH({ state }, payload) {
      if (state.segmentLocked || state.audioType === 'ayah') return;

      const present = (value) => value !== undefined && value !== null && value !== '';
      const { recitation, chapter, segmentsUrl, segments } = state;
      const key = `${chapter}:${payload.ayah}`;
      const data = segments[key];
      if (!data) return;

      const csrfTokenElement = document.querySelector('meta[name="csrf-token"]');
      const headers = { "Content-Type": "application/json" };
      if (csrfTokenElement) headers["X-CSRF-Token"] = csrfTokenElement.content;

      try {
        // Word segments and boundary times hit the same audio_segment row via
        // separate endpoint modes, so save them sequentially to avoid one request
        // overwriting the other's columns.
        if (payload.segments) {
          await fetch(`/${segmentsUrl}/${recitation}/save_segments.json`, {
            method: 'post',
            headers,
            body: JSON.stringify({ chapter_id: chapter, verse_key: key, segments: data.segments }),
          });
        }

        if (present(data.timestamp_from) && present(data.timestamp_to)) {
          const attrs = { recitation_id: recitation, verse_key: key, from: data.timestamp_from, to: data.timestamp_to };
          await fetch(`/${segmentsUrl}/${recitation}/save_segments.json?${$.param(attrs)}`, { method: 'post', headers });
        }
      } catch (error) {
        // Boundary sync is best-effort; the in-memory edit still stands and the
        // reviewer can re-save from the table if a write fails.
      }
    },
    // Req: when the first word starts before the ayah's own start time, pull the
    // ayah start back to (at most 200ms before) the first word. Any remaining gap
    // to the previous ayah is given to that ayah's end so no silence is orphaned.
    RECONCILE_AYAH_START({ state }, payload = {}) {
      if (state.segmentLocked || state.audioType === 'ayah') return;

      const present = (value) => value !== undefined && value !== null && value !== '';
      const { chapter, currentVerseNumber, segments, verseSegment } = state;
      if (!verseSegment || !present(verseSegment.timestamp_from)) return;

      const segmentsList = verseSegment.segments || [];

      // Only react to edits of the first word (word number 1).
      if (payload.index != null && Number((segmentsList[payload.index] || [])[0]) !== 1) return;

      const firstSegment = segmentsList.find((segment) => Number(segment[0]) === 1 && present(segment[1]));
      if (!firstSegment) return;

      const firstStart = Number(firstSegment[1]);
      const ayahStart = Number(verseSegment.timestamp_from);
      if (firstStart >= ayahStart) return;

      const prev = currentVerseNumber > 1 ? segments[`${chapter}:${currentVerseNumber - 1}`] : null;
      const prevEnd = (prev && present(prev.timestamp_to)) ? Number(prev.timestamp_to) : 0;

      const available = Math.max(0, firstStart - prevEnd);
      const leadIn = Math.min(200, available);
      const newAyahStart = firstStart - leadIn;
      const newPrevEnd = prevEnd + Math.max(0, available - 200);

      verseSegment.timestamp_from = newAyahStart;
      state.currentAyahTimeFrom = newAyahStart;
      this.dispatch("PERSIST_AYAH", { ayah: currentVerseNumber, segments: true });

      if (prev && newPrevEnd !== prevEnd) {
        prev.timestamp_to = newPrevEnd;
        this.dispatch("PERSIST_AYAH", { ayah: currentVerseNumber - 1 });
      }
    },
    // Req: extending the last word's end should also move the next ayah's start
    // and its first word (keeping that word's duration). The ripple stops there —
    // it does not cascade through the rest of the surah.
    RECONCILE_NEXT_AYAH({ state }, payload = {}) {
      if (state.segmentLocked || state.audioType === 'ayah') return;

      const present = (value) => value !== undefined && value !== null && value !== '';
      const { chapter, currentVerseNumber, versesCount, segments, verseSegment } = state;
      if (!verseSegment) return;

      const segmentsList = verseSegment.segments || [];
      let lastIndex = -1;
      let lastEnd = null;
      for (let i = segmentsList.length - 1; i >= 0; i--) {
        if (present(segmentsList[i][2])) { lastIndex = i; lastEnd = Number(segmentsList[i][2]); break; }
      }
      if (lastEnd === null) return;

      // Only ripple when the edit actually moved the last word — directly, or via
      // a timeline drag that pushed it. Editing an unrelated word must not touch
      // the next ayah.
      const changed = payload.indices || (payload.index != null ? [payload.index] : null);
      if (changed && !changed.includes(lastIndex)) return;

      let currentChanged = false;
      if (present(verseSegment.timestamp_to) && lastEnd > Number(verseSegment.timestamp_to)) {
        verseSegment.timestamp_to = lastEnd;
        state.currentAyahTimeTo = lastEnd;
        currentChanged = true;
      }

      if (currentVerseNumber < versesCount) {
        const next = segments[`${chapter}:${currentVerseNumber + 1}`];
        if (next) {
          const nextSegments = next.segments || [];
          const nextFirst = nextSegments.find((segment) => Number(segment[0]) === 1 && present(segment[1]) && present(segment[2]));
          const nextFirstStart = nextFirst ? Number(nextFirst[1])
            : (present(next.timestamp_from) ? Number(next.timestamp_from) : null);

          if (nextFirstStart !== null && lastEnd > nextFirstStart) {
            if (nextFirst) {
              const shift = lastEnd - Number(nextFirst[1]);
              nextFirst[1] = lastEnd;
              nextFirst[2] = Number(nextFirst[2]) + shift;
              next.segments = [...nextSegments];
            }
            next.timestamp_from = lastEnd;

            if (present(verseSegment.timestamp_to) && Number(verseSegment.timestamp_to) > lastEnd) {
              verseSegment.timestamp_to = lastEnd;
              state.currentAyahTimeTo = lastEnd;
            }
            currentChanged = true;

            this.dispatch("PERSIST_AYAH", { ayah: currentVerseNumber + 1, segments: !!nextFirst });
          }
        }
      }

      if (currentChanged) this.dispatch("PERSIST_AYAH", { ayah: currentVerseNumber, segments: true });
    },
    LOAD_AYAH({
                state
              }, payload) {
      if (state.autoSaveSegments && state.segmentsUnsaved && state.currentVerseKey) {
        this.dispatch("SAVE_AYAH_SEGMENTS");
      }

      const {
        chapter,
        segments,
        originalSegments,
        versesCount,
        recitation,
        audioType
      } = state;

      const verse = Number(payload.verse);

      if (verse < 1 || verse > versesCount) return;

      const verseKey = `${chapter}:${verse}`;

      state.currentWord = 1;
      state.verseSegment = segments[verseKey] || {
        segments: [],
      };
      state.repeatGroups = [];
      state.wordsText = segments[verseKey].words;

      state.verseOriginalSegment = originalSegments[verseKey];
      state.currentVerseNumber = verse;
      state.currentVerseKey = verseKey;
      state.fromFile = false;

      // keep the verse query param in sync with the current ayah, adding it
      // when missing so the url can always be shared for a specific ayah
      if (typeof window !== 'undefined' && window.history && window.location.pathname.includes('segment_builder')) {
        const url = new URL(window.location.href);
        url.searchParams.set('verse', verse);
        window.history.replaceState(window.history.state, '', url);
      }

      if (audioType == 'ayah') {
        state.quranicAudioUrl = state.verseSegment.audioUrl;
        state.audioSrc = state.quranicAudioUrl;
        state.autoPlay = payload.autoPlay;
      } else {
        state.currentAyahTimeFrom = state.verseSegment.timestamp_from;
        state.currentAyahTimeTo = state.verseSegment.timestamp_to;
      }

      // load segments data from localstorage
      const storedSegment = localStore.get(`${audioType}-${recitation}-${verseKey}`);
      if (storedSegment && storedSegment.length > 0) {
        state.verseSegment.segments = JSON.parse(storedSegment).segments;
      }

      const lastWord = state.wordsText.length - 1;
      const filledSegments = fillMissingWords(state.verseSegment.segments, lastWord);

      // Baseline against the saved/original segments, not the working copy, so
      // unsaved edits made before navigating away stay flagged on revisit.
      const savedSource = (originalSegments[verseKey] && originalSegments[verseKey].segments) || [];
      const savedBaseline = fillMissingWords(savedSource, lastWord);

      state.verseSegment.segments = filledSegments;
      state.loadedSegments = JSON.parse(JSON.stringify(savedBaseline));
      state.undoStack = [JSON.parse(JSON.stringify(filledSegments))];
      state.redoStack = [];
      state.segmentsUnsaved = normalizeForCompare(filledSegments) !== normalizeForCompare(savedBaseline);
      state.segmentsSaved = false;

      // Pull in letter segments for the batch around this ayah (and prefetch the
      // next batch near a boundary) only when the letters view is on.
      if (state.showLetters && audioType != 'ayah') {
        this.dispatch("ENSURE_LETTER_BATCHES", { verse });
      }

      setTimeout(() => {
        state.isManualAyahChange = false;
      }, 100);
    },
    LOAD_SEGMENTS({state}, payload) {
      const {
        chapter,
        recitation,
        currentVerseNumber,
        segmentsUrl,
        audioType,
        currentVerseKey
      } = state;

      state.loadingSegments = true;

      // Letter segments are omitted from the bulk load (see #letter_segments in
      // the controller) and fetched lazily per batch as the reviewer navigates.
      $.get(`/${segmentsUrl}/${recitation}/segments.json?chapter_id=${chapter}&a=${Math.random()}`).then((res) => {
        this.commit("SET_SEGMENTS", {
          segments: res.segments,
        });

        if (audioType != 'ayah') {
          state.quranicAudioUrl = res.fileUrl;
          state.publishedAudioUrl = res.publishedUrl || res.fileUrl;
          state.localAudio = res.localAudio || null;
        }

        this.commit("CHANGE_AYAH", {
          to: currentVerseNumber,
        });

        if (state.compareParam) {
          const ids = state.compareParam
            .split(',')
            .map((id) => Number(id.trim()))
            .filter((id) => id && id !== Number(state.recitation));

          [...new Set(ids)].forEach((id) => this.dispatch('ADD_COMPARE_RECITATION', { recitationId: id }));
        }
      }).always(() => {
        state.loadingSegments = false;
      });
    },
    // Fetch the letter segments for the batch of ayahs containing `verse`, plus
    // the next batch when the reviewer is near the current batch's end. Letters
    // are only needed while the "show letters" option is on, so callers guard on
    // that. Already-loaded batches are skipped so navigation never refetches.
    ENSURE_LETTER_BATCHES({ state, dispatch }, payload) {
      const verse = clampVerse(payload.verse, state.versesCount);
      const start = letterBatchStart(verse);
      dispatch("LOAD_LETTER_BATCH", { start });

      const end = start + LETTER_BATCH_SIZE - 1;
      if (verse >= end - LETTER_PREFETCH_LOOKAHEAD && end < state.versesCount) {
        dispatch("LOAD_LETTER_BATCH", { start: end + 1 });
      }
    },
    LOAD_LETTER_BATCH({ state }, payload) {
      const { start } = payload;
      if (start > state.versesCount) return;
      if (state.loadedLetterBatches.includes(start)) return;

      const { segmentsUrl, recitation, chapter } = state;
      const to = Math.min(start + LETTER_BATCH_SIZE - 1, state.versesCount);

      // Reserve the batch immediately so overlapping triggers (navigation +
      // prefetch) don't fire duplicate requests for it.
      state.loadedLetterBatches.push(start);
      pendingLetterRequests += 1;
      state.loadingLetters = true;

      $.get(`/${segmentsUrl}/${recitation}/letter_segments.json?chapter_id=${chapter}&from=${start}&to=${to}&a=${Math.random()}`)
        .then((res) => {
          const letters = res.letter_segments || {};

          Object.keys(letters).forEach((key) => {
            const target = state.segments[key];
            if (target) target.letter_segments = letters[key];
          });
        })
        .catch(() => {
          // Let a failed batch be retried on the next navigation into it.
          state.loadedLetterBatches = state.loadedLetterBatches.filter((batchStart) => batchStart !== start);
        })
        .always(() => {
          pendingLetterRequests = Math.max(0, pendingLetterRequests - 1);
          if (pendingLetterRequests === 0) state.loadingLetters = false;
        });
    },
    ADD_COMPARE_RECITATION({ state }, payload) {
      const recitationId = Number(payload.recitationId);
      if (!recitationId || recitationId === Number(state.recitation)) return;

      const exists = state.compareSources.some((source) => Number(source.recitationId) === recitationId);
      if (exists || state.compareLoadingRecitations.includes(recitationId)) return;

      const { segmentsUrl, chapter, audioType } = state;
      state.compareLoadingRecitations.push(recitationId);

      $.get(`/${segmentsUrl}/${recitationId}/segments.json?chapter_id=${chapter}&a=${Math.random()}`)
        .then((res) => {
          const segments = compareSegmentsFromResponse(res.segments, audioType);

          if (!Object.keys(segments).length) {
            this.commit('SET_ALERT', { text: `No segments found for recitation ${recitationId}` });
            return;
          }

          this.commit('ADD_COMPARE_SOURCE_FROM_RECITATION', { recitationId, segments });
        })
        .catch(() => {
          this.commit('SET_ALERT', { text: `Could not load segments for recitation ${recitationId}` });
        })
        .always(() => {
          state.compareLoadingRecitations = state.compareLoadingRecitations.filter((id) => id !== recitationId);
        });
    },
    SET_TIMESTAMP({
                    state
                  }, payload) {
      const time = payload.timestamp;
      state.currentTimestamp = time;

      const {
        currentVerseNumber,
        currentVerseKey,
        currentWord,
        segments,
        chapter,
        isLooingAyah,
        isLooingWord,
        versesCount,
        verseSegment,
        audioType
      } = state;

      if (state.compareSources.length) {
        const compareKey = audioType == 'ayah' ? currentVerseKey : currentVerseNumber;
        const active = {};

        state.compareSources.forEach((source) => {
          const sourceSegments = source.segments && source.segments[compareKey];
          if (sourceSegments && sourceSegments.length > 0) {
            active[source.id] = findVerseSegment(time, {segments: sourceSegments}).word;
          }
        });

        state.compareActiveWords = active;
      }

      if (state.playingRangeEnd != null) {
        if (time >= state.playingRangeEnd) {
          player && player.pause();
          state.playingRangeEnd = null;
        }
        return;
      }

      if (state.playingCompareEnd) {
        if (time >= state.playingCompareEnd) {
          player && player.pause();
          state.playingCompareEnd = null;
        }
      }

      if (state.playingWord) {
        if (time >= state.playingWordEnd) {
          player && player.pause();
          state.playingWord = null;
          state.playingWordEnd = null;
        }

        return;
      }

      if (isLooingWord) {
        const wordTiming = verseSegment?.segments?.[currentWord];
        if (!wordTiming) return;

        if (time > wordTiming[2]) {
          player && (player.currentTime = wordTiming[1] / 1000);
        }

        if (time < wordTiming[1]) {
          player && (player.currentTime = wordTiming[1] / 1000);
        }

        return;
      }

      if (audioType == 'ayah') {
        const {
          word
        } = findVerseSegment(
          time,
          segments[currentVerseKey],
          currentWord
        );
        state.currentWord = word;
        return;
      }

      if (!verseSegment || verseSegment.timestamp_from == undefined || verseSegment.timestamp_to == undefined) {
        return
      }

      const {
        word,
        verse
      } = findSegment(
        time,
        segments,
        currentVerseNumber,
        chapter,
        currentWord,
        versesCount
      );

      // `word` belongs to `verse`. When looping or locked to this ayah the view
      // stays put, so a word from another ayah (e.g. an earlier ayah's return
      // pass) must not light up here.
      const otherVerse = verse && verse != currentVerseNumber;
      state.currentWord = otherVerse && (isLooingAyah || state.lockAyah) ? null : word;

      if (isLooingAyah) {
        if (time > verseSegment.timestamp_to) {
          player && (player.currentTime = verseSegment.timestamp_from / 1000);
        }

        if (time < verseSegment.timestamp_from) {
          player && (player.currentTime = verseSegment.timestamp_from / 1000);
        }

        return;
      }

      if (verse && verse != currentVerseNumber) {
        if (state.lockAyah) {
          if (!player?.paused) player?.pause()
        } else {
          state.currentVerseNumber = verse;
          this.dispatch("LOAD_AYAH", {verse});
        }
      }
    }
  },
  plugins: debug ? [createLogger(), trackUnsavedSegments] : [trackUnsavedSegments],
});

export default store;