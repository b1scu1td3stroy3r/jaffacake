const path = require('path');
const express = require('express');
const { STATUSES, DIFFICULTIES } = require('./db');
const views = require('./views');
const { renderWriteup, filename } = require('./writeup');

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);
const text = (value) => (typeof value === 'string' ? value : '');
const oneOf = (value, options) => (options.includes(value) ? value : options[0]);

const readBox = (body = {}) => ({
  name: text(body.name).trim(),
  platform: text(body.platform).trim(),
  os: text(body.os).trim(),
  ip: text(body.ip).trim(),
  difficulty: oneOf(body.difficulty, DIFFICULTIES),
  status: oneOf(body.status, STATUSES),
  skills: text(body.skills),
  notes: text(body.notes),
  secrets: text(body.secrets),
  retired: body.retired === '1' ? 1 : 0,
});
const readStep = (body = {}) => ({
  title: text(body.title).trim(), body: text(body.body), commands: text(body.commands),
});

function createApp(store) {
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    // Notes hold credentials, so refuse requests that other websites could trigger:
    // unknown host names (DNS rebinding) and cross-site form posts.
    if (!LOCAL_HOSTS.has(req.hostname)) return res.status(403).send('JaffaCake only answers on localhost.');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const origin = req.get('origin');
      if (origin && origin !== `http://${req.get('host')}`) return res.status(403).send('Cross-site request refused.');
    }
    res.set({
      'Content-Security-Policy': "default-src 'none'; style-src 'self' 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'Cache-Control': 'no-store',
    });
    return next();
  });
  app.use(express.urlencoded({ extended: false, limit: '5mb' }));
  app.get('/style.css', (req, res) => res.sendFile(path.join(__dirname, 'style.css')));

  const loadBox = async (req, res, next) => {
    req.box = /^\d{1,15}$/.test(req.params.id) ? await store.getBox(Number(req.params.id)) : undefined;
    if (!req.box) return res.status(404).send(views.message('Not found', "That box doesn't exist. It may have been deleted."));
    return next();
  };
  const loadStep = async (req, res, next) => {
    req.step = /^\d{1,15}$/.test(req.params.step) ? await store.getStep(req.box.id, Number(req.params.step)) : undefined;
    if (!req.step) return res.status(404).send(views.message('Not found', "That step doesn't exist. It may have been deleted."));
    return next();
  };

  app.get('/', async (req, res) => res.send(views.home(await store.listBoxes())));
  app.get('/boxes/new', (req, res) => res.send(views.boxForm({})));
  app.post('/boxes', async (req, res) => {
    const box = readBox(req.body);
    if (!box.name) return res.status(400).send(views.boxForm(box, 'Give the box a name.'));
    return res.redirect(303, `/boxes/${await store.addBox(box)}`);
  });

  app.get('/boxes/:id', loadBox, (req, res) => res.send(views.boxPage(req.box)));
  app.get('/boxes/:id/edit', loadBox, (req, res) => res.send(views.boxForm(req.box)));
  app.post('/boxes/:id', loadBox, async (req, res) => {
    const box = readBox(req.body);
    if (!box.name) return res.status(400).send(views.boxForm({ ...box, id: req.box.id }, 'Give the box a name.'));
    await store.updateBox(req.box.id, box);
    return res.redirect(303, `/boxes/${req.box.id}`);
  });
  app.post('/boxes/:id/delete', loadBox, async (req, res) => {
    await store.deleteBox(req.box.id);
    res.redirect(303, '/');
  });

  app.post('/boxes/:id/steps', loadBox, async (req, res) => {
    const step = readStep(req.body);
    if (!step.title) return res.status(400).send(views.boxPage(req.box, 'Say what you did in this step.', step));
    await store.addStep(req.box.id, step);
    return res.redirect(303, `/boxes/${req.box.id}`);
  });
  app.get('/boxes/:id/steps/:step', loadBox, loadStep, (req, res) => res.send(views.stepPage(req.box, req.step)));
  app.post('/boxes/:id/steps/:step', loadBox, loadStep, async (req, res) => {
    const step = readStep(req.body);
    if (!step.title) return res.status(400).send(views.stepPage(req.box, { ...step, id: req.step.id }, 'Say what you did in this step.'));
    await store.updateStep(req.box.id, req.step.id, step);
    return res.redirect(303, `/boxes/${req.box.id}`);
  });
  app.post('/boxes/:id/steps/:step/delete', loadBox, loadStep, async (req, res) => {
    await store.deleteStep(req.box.id, req.step.id);
    res.redirect(303, `/boxes/${req.box.id}`);
  });

  app.get('/boxes/:id/writeup', loadBox, (req, res) => {
    if (!req.box.retired) return res.status(403).send(views.message('Not yet', "This box isn't marked as one you can publish."));
    if (req.query.download) res.attachment(filename(req.box.name));
    return res.type('html').send(renderWriteup(req.box));
  });

  app.use((req, res) => res.status(404).send(views.message('Not found', "There's nothing at that address.")));
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    res.status(status).send(views.message('Something went wrong', status === 413
      ? 'That was too big to save. The limit is 5 MB.' : 'Your change may not have been saved. The terminal has the details.'));
  });
  return app;
}

module.exports = { createApp };
