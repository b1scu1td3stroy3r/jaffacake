const { STATUSES, DIFFICULTIES } = require('./db');
const { esc, prose } = require('./html');

const page = (title, body) => `<!DOCTYPE html>
<html lang="en-GB">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)} · JaffaCake</title>
  <link rel="stylesheet" href="/style.css">
</head>
<body>
  <header><a href="/">JaffaCake</a></header>
  <main>${body}</main>
</body>
</html>`;

const input = (name, label, value, attrs = '') =>
  `<label>${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const area = (name, label, value, rows, hint = '', className = '') =>
  `<label>${label}${hint ? ` <small>${hint}</small>` : ''}<textarea name="${name}" rows="${rows}" class="${className}">${esc(value)}</textarea></label>`;
const select = (name, label, options, value) =>
  `<label>${label}<select name="${name}">${options.map((option) =>
    `<option value="${esc(option)}"${option === value ? ' selected' : ''}>${esc(option || 'Not set')}</option>`).join('')}</select></label>`;
const remove = (action, what) => `<details class="remove"><summary>Delete ${what}</summary>
  <form method="post" action="${action}"><p>This can't be undone.</p><button class="danger">Yes, delete it</button></form></details>`;

function home(boxes) {
  const rows = boxes.map((box) => `<li><a href="/boxes/${box.id}"><strong>${esc(box.name)}</strong>
    <span>${esc([box.platform, box.difficulty, box.os].filter(Boolean).join(' · ') || 'No details yet')}</span>
    <em class="s${STATUSES.indexOf(box.status)}">${esc(box.status)}</em>
    <span>${box.steps} ${box.steps === 1 ? 'step' : 'steps'}</span></a></li>`).join('');
  return page('Boxes', `<div class="bar"><h1>Boxes</h1><a class="button" href="/boxes/new">Add a box</a></div>
    ${boxes.length ? `<ul class="boxes">${rows}</ul>`
    : '<p>Nothing here yet. Add the box you\'re working on, then log each step as you go.</p>'}`);
}

function boxForm(box, error) {
  const editing = Boolean(box.id);
  return page(editing ? `Edit ${box.name}` : 'Add a box', `<h1>${editing ? `Edit ${esc(box.name)}` : 'Add a box'}</h1>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
    <form method="post" action="${editing ? `/boxes/${box.id}` : '/boxes'}">
      ${input('name', 'Name', box.name, 'required maxlength="120"')}
      <div class="row">
        ${input('platform', 'Platform', box.platform ?? 'Hack The Box')}
        ${input('os', 'Operating system', box.os)}
        ${input('ip', 'Target IP', box.ip)}
      </div>
      <div class="row">
        ${select('difficulty', 'Difficulty', DIFFICULTIES, box.difficulty ?? '')}
        ${select('status', 'Status', STATUSES, box.status)}
      </div>
      ${area('skills', 'Skills used', box.skills, 3, 'one per line')}
      ${area('notes', 'Private notes', box.notes, 5, 'never exported')}
      ${area('secrets', 'Keep out of the write-up', box.secrets, 3, 'passwords, keys and so on, one per line', 'mono')}
      <label class="check"><input type="checkbox" name="retired" value="1"${box.retired ? ' checked' : ''}> The platform allows write-ups for this box (it's retired, for example)</label>
      <button>${editing ? 'Save changes' : 'Add box'}</button>
      <a href="${editing ? `/boxes/${box.id}` : '/'}">Cancel</a>
    </form>
    ${editing ? remove(`/boxes/${box.id}/delete`, 'this box and its steps') : ''}`);
}

const stepFields = (step) => `${input('title', 'What you did', step.title, 'required maxlength="200"')}
  ${area('body', 'How and why', step.body, 4, 'blank line for a new paragraph, `backticks` for code')}
  ${area('commands', 'Commands and output', step.commands, 5, '', 'mono')}`;

function boxPage(box, error, draft = {}) {
  const details = [box.platform, box.difficulty, box.os, box.ip].filter(Boolean).map(esc).join(' · ');
  return page(box.name, `<div class="bar"><h1>${esc(box.name)}</h1><a class="button quiet" href="/boxes/${box.id}/edit">Edit box</a></div>
    <p><em class="s${STATUSES.indexOf(box.status)}">${esc(box.status)}</em> ${details}</p>
    ${box.notes ? `<details open><summary>Private notes</summary>${prose(box.notes)}</details>` : ''}
    <ol class="steps">${box.steps.map((step) => `<li>
      <h2>${esc(step.title)}</h2>${prose(step.body)}
      ${step.commands?.trim() ? `<pre>${esc(step.commands)}</pre>` : ''}
      <a href="/boxes/${box.id}/steps/${step.id}">Edit step</a></li>`).join('')}</ol>
    <h2>Add a step</h2>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
    <form method="post" action="/boxes/${box.id}/steps">${stepFields(draft)}<button>Add step</button></form>
    <h2>Write-up</h2>
    ${!box.steps.length ? '<p>Add a step first, then you can export a write-up.</p>'
    : box.retired ? `<p>Flags and anything in "Keep out of the write-up" are replaced with [REDACTED]. Read it through before you publish it.</p>
        <p><a class="button" href="/boxes/${box.id}/writeup" target="_blank">Preview</a> <a class="button quiet" href="/boxes/${box.id}/writeup?download=1">Download HTML</a></p>`
    : `<p>Many platforms, including Hack The Box, ban write-ups for active boxes, even with the flags removed. Once this one is allowed, tick the box under <a href="/boxes/${box.id}/edit">Edit box</a> to export it.</p>`}`);
}

const stepPage = (box, step, error) => page('Edit step', `<h1>Edit step</h1>
  ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
  <form method="post" action="/boxes/${box.id}/steps/${step.id}">${stepFields(step)}<button>Save changes</button> <a href="/boxes/${box.id}">Cancel</a></form>
  ${remove(`/boxes/${box.id}/steps/${step.id}/delete`, 'this step')}`);

const message = (title, text) => page(title, `<h1>${esc(title)}</h1><p>${esc(text)}</p><p><a href="/">Back to your boxes</a></p>`);

module.exports = { home, boxForm, boxPage, stepPage, message };
