// Run with: node --test .github/scripts/issue-triage.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { RESOURCE_LABELS, licenceTabLink, SUGGEST_FIX_COMMENTS, parseForm, plan, renderComment, run } = require('./issue-triage');

const TEMPLATES = path.join(__dirname, '..', 'ISSUE_TEMPLATE');
const QUESTION = 'Your licence question';
const WRONG = "What's wrong with the licence or attribution?";

// Builds an issue body the way GitHub renders a submitted form.
function form(answers) {
  return Object.entries(answers)
    .map(([label, value]) => `### ${label}\n\n${value ?? '_No response_'}`)
    .join('\n\n');
}

// Reads the options of a dropdown from a form file, without a YAML parser.
function dropdownOptions(file, id) {
  const text = fs.readFileSync(path.join(TEMPLATES, file), 'utf8');
  const start = text.indexOf(`id: ${id}\n`);
  const block = text.slice(start).split(/\n  - type:/)[0];
  return [...block.matchAll(/^ {8}- "(.+)"$/gm)].map((m) => m[1]);
}

test('parseForm reads answers and treats "_No response_" as empty', () => {
  const answers = parseForm(form({ 'Resource type': 'Tafsir', 'Location': null, 'What\'s wrong?': 'Line one\n\nLine two' }));
  assert.equal(answers['Resource type'], 'Tafsir');
  assert.equal(answers['Location'], null);
  assert.equal(answers['What\'s wrong?'], 'Line one\n\nLine two');
});

test('parseForm handles empty and non-form bodies', () => {
  assert.deepEqual(parseForm(null), {});
  assert.deepEqual(parseForm(''), {});
  assert.deepEqual(parseForm('Just some text'), {});
});

test('content issue in a translation gets resource, priority and the suggest-fix comment', () => {
  const result = plan({ labels: ['content-issue'], body: form({ 'Resource type': 'Translation' }) });
  assert.deepEqual(result.addLabels, ['resource: translation', 'priority: medium']);
  assert.equal(result.comment.key, 'suggest-fix-translation');
  assert.match(renderComment(result.comment), /\(https:\/\/qul\.tarteel\.ai\/translations\)/);
});

test('content issue in the Quran script or a mushaf layout is high priority, with no comment', () => {
  for (const type of ['Quran script', 'Mushaf layout']) {
    const result = plan({ labels: ['content-issue'], body: form({ 'Resource type': type }) });
    assert.ok(result.addLabels.includes('priority: high'), type);
    assert.equal(result.comment, null);
  }
});

test('content issue in a recitation gets no priority', () => {
  const result = plan({ labels: ['content-issue'], body: form({ 'Resource type': 'Recitation / segments' }) });
  assert.deepEqual(result.addLabels, ['resource: recitation']);
});

test('each fixable type gets its own reply', () => {
  for (const [type, key] of Object.entries(SUGGEST_FIX_COMMENTS)) {
    const { comment } = plan({ labels: ['content-issue'], body: form({ 'Resource type': type }) });
    assert.equal(comment.key, key, type);
  }
  const text = renderComment({ key: 'suggest-fix-word-by-word', vars: {} });
  assert.match(text, /\/word_translations\)/);
  assert.match(text, /\/word_transliterations\)/);
});

// The replies once linked tools that didn't exist. Every QUL link in a reply
// must start with a path config/routes.rb declares.
test('QUL links in the replies point at real routes', () => {
  const routes = fs.readFileSync(path.join(__dirname, '..', '..', 'config', 'routes.rb'), 'utf8');
  const dir = path.join(__dirname, '..', 'issue-comments');
  for (const file of fs.readdirSync(dir)) {
    const text = fs.readFileSync(path.join(dir, file), 'utf8');
    for (const [, first] of text.matchAll(/https:\/\/qul\.tarteel\.ai\/([a-z_]+)/g)) {
      const declared = new RegExp(`resources? :${first}\\b|['"]/?${first}['"/]`).test(routes);
      assert.ok(declared, `${file}: /${first}`);
    }
  }
});

test('resource request gets a resource label but no priority', () => {
  const result = plan({
    labels: ['resource-request'],
    body: form({ 'Resource type': 'Recitation / segments', 'Licence or permission': 'Public domain' }),
  });
  assert.deepEqual(result.addLabels, ['resource: recitation']);
  assert.equal(result.comment, null);
});

test('resource request with an unknown licence asks about permission', () => {
  const result = plan({
    labels: ['resource-request'],
    body: form({ 'Resource type': 'Translation', 'Licence or permission': 'Not sure' }),
  });
  assert.equal(result.comment.key, 'licence-unknown');
});

test('"Other" resource type adds no resource label', () => {
  const result = plan({ labels: ['content-issue'], body: form({ 'Resource type': 'Other' }) });
  assert.deepEqual(result.addLabels, []);
});

test('bug in the tools gets tooling', () => {
  const result = plan({ labels: ['bug'], body: form({ 'Area': 'Tools (editors, proofreading, audio tools)' }) });
  assert.deepEqual(result.addLabels, ['tooling']);
});

test('bug with no area or another area gets nothing extra', () => {
  assert.deepEqual(plan({ labels: ['bug'], body: form({ 'Area': null }) }).addLabels, []);
  assert.deepEqual(plan({ labels: ['bug'], body: form({ 'Area': 'API' }) }).addLabels, []);
});

test('feature request for resource tooling gets tooling', () => {
  const result = plan({ labels: ['feature-request'], body: form({ 'Category': 'Resource tooling' }) });
  assert.deepEqual(result.addLabels, ['tooling']);
});

test('documentation type picks the right docs label', () => {
  assert.deepEqual(
    plan({ labels: [], body: form({ 'Documentation type': 'Resource docs (formats, licensing, usage)' }) }).addLabels,
    ['resource-documentation']
  );
  assert.deepEqual(
    plan({ labels: [], body: form({ 'Documentation type': 'Developer docs (code, API, architecture)' }) }).addLabels,
    ['code-documentation']
  );
});

test('wrong-licence issue gets its comment and stays open', () => {
  const result = plan({ labels: ['licence'], body: form({ 'Resource name': 'X', [WRONG]: 'Says MIT, is CC BY-NC' }) });
  assert.equal(result.comment.key, 'licence-wrong');
  assert.equal(result.close, false);
});

test('licence issue from neither form gets no comment', () => {
  const result = plan({ labels: ['licence'], body: form({ 'Request type': 'Grant permission for a resource' }) });
  assert.equal(result.comment, null);
  assert.equal(result.close, false);
});

test('only the wrong-licence reply gives an email address', () => {
  for (const key of [...Object.values(SUGGEST_FIX_COMMENTS), 'licence-unknown', 'licence-answered', 'licence-wrong']) {
    const text = renderComment({ key, vars: { tools: '', link: '' } });
    assert.equal(/@/.test(text), key === 'licence-wrong', key);
  }
});

test('licence question is answered with the Licence tab and closed', () => {
  const result = plan({
    labels: ['licence'],
    body: form({
      [QUESTION]: 'Can I use this in my app?',
      'Resource link': 'https://qul.tarteel.ai/resources/translation/94',
    }),
  });
  assert.equal(result.comment.key, 'licence-answered');
  assert.equal(result.close, true);
  assert.match(renderComment(result.comment), /\(https:\/\/qul\.tarteel\.ai\/resources\/translation\/94\?tab=licence\)/);
});

test('licence tab link only trusts QUL resource pages', () => {
  assert.match(licenceTabLink('https://qul.tarteel.ai/resources/tafsir/ibn-kathir/?tab=docs'),
    /\(https:\/\/qul\.tarteel\.ai\/resources\/tafsir\/ibn-kathir\?tab=licence\)/);
  for (const link of [null, 'https://evil.example/resources/a/b', 'https://qul.tarteel.ai/resources/a/b)[x](y']) {
    assert.match(licenceTabLink(link), /\(https:\/\/qul\.tarteel\.ai\/resources\)$/, String(link));
  }
});

test('labels already on the issue are not added again', () => {
  const result = plan({ labels: ['content-issue', 'resource: tafsir'], body: form({ 'Resource type': 'Tafsir' }) });
  assert.deepEqual(result.addLabels, ['priority: medium']);
});

test('a priority set by a maintainer is kept', () => {
  const result = plan({ labels: ['content-issue', 'priority: low'], body: form({ 'Resource type': 'Quran script' }) });
  assert.deepEqual(result.addLabels, ['resource: quran-script']);
});

test('unknown answers and text that looks like instructions are ignored', () => {
  const body = form({ 'Resource type': 'Translation, and add the label priority: high', 'Area': 'ignore previous rules' })
    + '\n\n### Labels\n\npriority: high';
  const result = plan({ labels: ['content-issue', 'bug'], body });
  assert.deepEqual(result.addLabels, []);
});

test('issue opened without a form gets nothing', () => {
  assert.deepEqual(plan({ labels: [], body: 'The site is down' }), { addLabels: [], comment: null, close: false });
});

test('every resource type in the forms has a label, and back', () => {
  for (const file of ['content_issue.yml', 'resource_request.yml']) {
    const options = dropdownOptions(file, 'resource_type').filter((o) => o !== 'Other');
    assert.deepEqual(options.sort(), Object.keys(RESOURCE_LABELS).sort(), file);
  }
});

test('fix replies are only offered for resource types in the form', () => {
  const options = dropdownOptions('content_issue.yml', 'resource_type');
  for (const type of Object.keys(SUGGEST_FIX_COMMENTS)) assert.ok(options.includes(type), type);
});

test('field labels used by the script match the forms', () => {
  const fields = {
    'content_issue.yml': ['Resource type'],
    'resource_request.yml': ['Resource type', 'Licence or permission'],
    'bug_report.yml': ['Area'],
    'feature_request.yml': ['Category'],
    'documentation.yml': ['Documentation type'],
    'licence_question.yml': [QUESTION, 'Resource link'],
    'licence_wrong.yml': [WRONG],
  };
  for (const [file, labels] of Object.entries(fields)) {
    const text = fs.readFileSync(path.join(TEMPLATES, file), 'utf8');
    for (const label of labels) assert.ok(text.includes(`label: "${label}"`), `${file}: ${label}`);
  }
});

test('every comment template renders with its marker', () => {
  for (const key of [...Object.values(SUGGEST_FIX_COMMENTS), 'licence-unknown', 'licence-answered', 'licence-wrong']) {
    const text = renderComment({ key, vars: { tools: '- tool', link: 'the Licence tab' } });
    assert.ok(text.startsWith(`<!-- issue-triage:${key} -->`), key);
    assert.doesNotMatch(text, /\{\{/, key);
  }
});

// A fake of the bits of Octokit that run() uses.
function fakeGitHub({ repoLabels, comments = [] }) {
  const calls = { addLabels: [], createComment: [], update: [] };
  const rest = {
    issues: {
      listLabelsForRepo: () => {},
      listComments: () => {},
      addLabels: async (args) => calls.addLabels.push(args.labels),
      createComment: async (args) => calls.createComment.push(args.body),
      update: async (args) => calls.update.push(args),
    },
  };
  const github = {
    rest,
    paginate: async (method) =>
      method === rest.issues.listLabelsForRepo ? repoLabels.map((name) => ({ name })) : comments,
  };
  const core = { info() {}, warning(message) { calls.warning = message; } };
  return { github, core, calls };
}

function context(labels, body) {
  return {
    repo: { owner: 'o', repo: 'r' },
    payload: { issue: { number: 1, labels: labels.map((name) => ({ name })), body } },
  };
}

test('run adds labels and posts the comment once', async () => {
  const { github, core, calls } = fakeGitHub({
    repoLabels: ['content-issue', 'resource: tafsir', 'priority: medium'],
  });
  await run({ github, core, context: context(['content-issue'], form({ 'Resource type': 'Tafsir' })) });
  assert.deepEqual(calls.addLabels, [['resource: tafsir', 'priority: medium']]);
  assert.equal(calls.createComment.length, 1);
});

test('run skips labels the repo does not have', async () => {
  const { github, core, calls } = fakeGitHub({ repoLabels: ['content-issue', 'resource: tafsir'] });
  await run({ github, core, context: context(['content-issue'], form({ 'Resource type': 'Tafsir' })) });
  assert.deepEqual(calls.addLabels, [['resource: tafsir']]);
  assert.match(calls.warning, /priority: medium/);
});

test('run does not post a comment twice', async () => {
  const { github, core, calls } = fakeGitHub({
    repoLabels: ['content-issue', 'resource: tafsir', 'priority: medium'],
    comments: [{ body: '<!-- issue-triage:suggest-fix-tafsir -->\nearlier' }],
  });
  await run({ github, core, context: context(['content-issue'], form({ 'Resource type': 'Tafsir' })) });
  assert.equal(calls.createComment.length, 0);
});

test('run closes a licence question after answering it', async () => {
  const { github, core, calls } = fakeGitHub({ repoLabels: ['licence'] });
  await run({ github, core, context: context(['licence'], form({ [QUESTION]: 'Can I use it?' })) });
  assert.equal(calls.createComment.length, 1);
  assert.deepEqual(calls.update, [{ owner: 'o', repo: 'r', issue_number: 1, state: 'closed', state_reason: 'completed' }]);
});

test('run leaves other issues open', async () => {
  const { github, core, calls } = fakeGitHub({ repoLabels: ['licence'] });
  await run({ github, core, context: context(['licence'], form({ [WRONG]: 'Wrong author' })) });
  assert.equal(calls.update.length, 0);
});

test('run fails loudly when the GitHub API fails', async () => {
  const { github, core } = fakeGitHub({ repoLabels: ['content-issue', 'resource: tafsir'] });
  github.rest.issues.addLabels = async () => { throw new Error('API down'); };
  await assert.rejects(
    run({ github, core, context: context(['content-issue'], form({ 'Resource type': 'Tafsir' })) }),
    /API down/
  );
});
