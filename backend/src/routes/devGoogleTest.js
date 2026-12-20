import { Router } from 'express';

const router = Router();

router.get('/dev/google-test', (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID || '';

  res.type('html').send(`<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>Euphoria auth test</title>
</head>
<body style="font-family: sans-serif; max-width: 760px; margin: 30px auto;">
  <h2>Euphoria auth test</h2>

  <h3>1. Google</h3>
  <div id="btn"></div>
  <pre id="google-out"></pre>

  <h3>2. Password (admin, scorer and captain only)</h3>
  <input id="pw" type="password" placeholder="password" style="width: 260px">
  <button onclick="sendPassword()">Submit password</button>
  <pre id="pw-out"></pre>

  <h3>3. Call any route</h3>
  <select id="method">
    <option>GET</option>
    <option>POST</option>
    <option>PATCH</option>
    <option>DELETE</option>
  </select>
  <input id="path" value="/api/v1/auth/me" style="width: 360px">
  <button onclick="send()">Send</button>
  <button onclick="logout()">Logout</button>
  <br>
  <textarea id="body" rows="4" style="width: 100%; margin-top: 8px" placeholder="JSON body (optional)"></textarea>
  <pre id="out"></pre>

  <script>
    var idToken = '';

    function show(id, status, body) {
      document.getElementById(id).textContent =
        'HTTP ' + status + '\\n' + JSON.stringify(body, null, 2);
    }

    async function call(method, path, payload) {
      var options = { method: method, headers: { 'Content-Type': 'application/json' } };
      if (payload) options.body = JSON.stringify(payload);
      var r = await fetch(path, options);
      var body = null;
      try { body = await r.json(); } catch (e) {}
      return { status: r.status, body: body };
    }

    async function onGoogle(resp) {
      idToken = resp.credential;
      var r = await call('POST', '/api/v1/auth/google', { idToken: idToken });
      show('google-out', r.status, r.body);
    }

    async function sendPassword() {
      var r = await call('POST', '/api/v1/auth/password', {
        idToken: idToken,
        password: document.getElementById('pw').value
      });
      show('pw-out', r.status, r.body);
    }

    async function send() {
      var text = document.getElementById('body').value.trim();
      var payload = null;
      try {
        payload = text ? JSON.parse(text) : null;
      } catch (e) {
        document.getElementById('out').textContent = 'Your JSON body is not valid';
        return;
      }
      var r = await call(
        document.getElementById('method').value,
        document.getElementById('path').value,
        payload
      );
      show('out', r.status, r.body);
    }

    async function logout() {
      var r = await call('POST', '/api/v1/auth/logout');
      show('out', r.status, r.body);
    }

    function init() {
      google.accounts.id.initialize({
        client_id: ${JSON.stringify(clientId)},
        callback: onGoogle
      });
      google.accounts.id.renderButton(document.getElementById('btn'), {
        theme: 'outline',
        size: 'large'
      });
    }
  </script>
  <script src="https://accounts.google.com/gsi/client" async defer onload="init()"></script>
</body>
</html>`);
});

export default router;