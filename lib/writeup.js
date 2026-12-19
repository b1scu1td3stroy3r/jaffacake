const { esc, prose, lines } = require('./html');

/** Remove flags and anything listed as a secret. */
function redact(text, secrets = []) {
  let out = String(text ?? '');
  // Longest first, so a secret that contains another one is removed whole.
  for (const secret of [...secrets].sort((a, b) => b.length - a.length)) {
    out = out.split(secret).join('[REDACTED]');
  }
  return out
    .replace(/\b[A-Za-z0-9_]{2,20}\{[^{}\r\n]{3,200}\}/g, '[REDACTED_FLAG]')
    .replace(/\b[a-f0-9]{32}\b/gi, '[REDACTED_FLAG]');
}

/** Build a standalone write-up page. Everything in it is redacted, then escaped. */
function renderWriteup(box) {
  const secrets = lines(box.secrets);
  const clean = (text) => redact(text, secrets);
  const facts = [['Platform', box.platform], ['Difficulty', box.difficulty], ['OS', box.os], ['Target IP', box.ip]]
    .filter(([, value]) => value);
  const skills = lines(box.skills);

  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(clean(box.name))} write-up</title>
  <style>
    body { margin: 0; padding: 2rem 1rem; background: #0b111a; color: #b6c2d2; font: 1rem/1.65 system-ui, -apple-system, "Segoe UI", sans-serif; }
    main { max-width: 50rem; margin: 0 auto; }
    h1, h2 { color: #f8fafc; line-height: 1.25; }
    h1 { margin-top: 0; padding-bottom: .5rem; border-bottom: 2px solid #9fef00; }
    h2 { margin-top: 2.2rem; font-size: 1.35rem; color: #9fef00; }
    dl { display: flex; flex-wrap: wrap; gap: .8rem 2.5rem; padding: 1rem; background: #141d2b; border-radius: 6px; }
    dt { font-size: .85rem; color: #9fef00; }
    dd { margin: 0; color: #f8fafc; overflow-wrap: anywhere; }
    code, pre { font-family: ui-monospace, Consolas, Menlo, monospace; font-size: .9em; }
    p code { padding: .1em .35em; background: #1e293b; color: #9fef00; border-radius: 4px; overflow-wrap: anywhere; }
    pre { padding: 1rem; overflow-x: auto; background: #070b11; color: #e2e8f0; border: 1px solid #1e293b; border-radius: 6px; }
  </style>
</head>
<body>
  <main>
    <h1>${esc(clean(box.name))}</h1>
${facts.length ? `    <dl>${facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${esc(clean(value))}</dd></div>`).join('')}</dl>\n` : ''}${
  skills.length ? `    <h2>Skills used</h2>\n    <ul>${skills.map((skill) => `<li>${esc(clean(skill))}</li>`).join('')}</ul>\n` : ''}${
  box.steps.map((step, index) => `    <section>
      <h2>${index + 1}. ${esc(clean(step.title))}</h2>
      ${prose(clean(step.body))}
      ${String(step.commands ?? '').trim() ? `<pre><code>${esc(clean(step.commands).replace(/\s+$/, ''))}</code></pre>` : ''}
    </section>`).join('\n')}
  </main>
</body>
</html>
`;
}

const filename = (name) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'box'}.html`;

module.exports = { redact, renderWriteup, filename };
