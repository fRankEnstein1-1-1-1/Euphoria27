import { Router } from 'express';

const router = Router();

router.get('/dev/google-test', (req, res) => {
    const clientId = process.env.GOOGLE_CLIENT_ID || '';

    res.type('html').send(`<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>Google sign-in test</title>
</head>
<body style="font-family: sans-serif; max-width: 720px; margin: 40px auto;">
  <h2>Google sign-in test</h2>
  <div id="btn"></div>
  <h3>ID token</h3>
  <textarea id="token" rows="5" style="width: 100%"></textarea>
  <h3>API response</h3>
  <pre id="out"></pre>
  <script>
    function init() {
      google.accounts.id.initialize({
        client_id: ${JSON.stringify(clientId)},
        callback: async function (resp) {
          document.getElementById('token').value = resp.credential;
          const r = await fetch('/api/v1/auth/google', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken: resp.credential })
          });
          const body = await r.json();
          document.getElementById('out').textContent =
            'HTTP ' + r.status + ' ' + JSON.stringify(body, null, 2);
        }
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