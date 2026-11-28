/* Agent console. Public page, gated actions: every button here calls an api/
   route that checks the session server side. Nothing on this page is a
   security control; the server decides. */
(function () {
  'use strict';

  var N = window.Netwik;
  var who = document.getElementById('who');
  var form = document.getElementById('signin');
  var signout = document.getElementById('signout');
  var authmsg = document.getElementById('authmsg');
  var check = document.getElementById('check');
  var match = document.getElementById('match');
  var runButtons = Array.prototype.slice.call(document.querySelectorAll('.nk-runbtn'));
  var out = document.getElementById('out');

  var state = { user: null, liveCalls: false, snow: false, snowHost: null };

  function enable(button, on) {
    if (!button) return;
    button.disabled = !on;
    button.style.opacity = on ? '1' : '.4';
    button.style.cursor = on ? 'pointer' : 'not-allowed';
  }

  function render() {
    if (state.user) {
      var bits = ['Signed in as ' + state.user];
      bits.push(state.liveCalls ? 'model calls on' : 'model calls off');
      bits.push(state.snow ? 'instance ' + (state.snowHost || 'configured') : 'instance not configured');
      who.textContent = bits.join(' · ');
      form.style.display = 'none';
      signout.style.display = 'inline-block';
    } else {
      who.textContent = 'Not signed in. Anyone may read this page; running anything needs a sign-in.';
      form.style.display = 'flex';
      signout.style.display = 'none';
    }
    enable(check, Boolean(state.user) && state.snow);
    enable(match, Boolean(state.user) && state.snow);
    runButtons.forEach(function (b) { enable(b, Boolean(state.user) && state.snow); });
  }

  function readJson(response) {
    return response.json()
      .catch(function () { return { error: 'The server did not return JSON.' }; })
      .then(function (data) { return { status: response.status, data: data }; });
  }

  function post(path, body) {
    return fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body || {})
    }).then(readJson);
  }

  function refresh() {
    return fetch('/api/me').then(readJson).then(function (result) {
      var data = result.data || {};
      state.user = data.user || null;
      state.liveCalls = Boolean(data.liveCalls);
      state.snow = Boolean(data.serviceNowConfigured);
      state.snowHost = data.serviceNowHost || null;
      render();
    }).catch(function () {
      who.textContent = 'Could not reach the server.';
    });
  }

  /* Shared pattern: disable the button, tick a counter while waiting, print the
     result. The counter matters because a function on this plan is cut off
     after a fixed time, and a slow call should be visible as slow. */
  function runAction(button, path, introText) {
    enable(button, false);
    var started = Date.now();
    out.textContent = introText;

    var ticking = setInterval(function () {
      out.textContent = introText + '\n\nWaiting… '
        + Math.round((Date.now() - started) / 1000) + 's elapsed in the browser.';
    }, 1000);

    function finish(text) {
      clearInterval(ticking);
      out.textContent = text;
      render();
    }

    post(path).then(function (result) {
      finish('Round trip: ' + ((Date.now() - started) / 1000).toFixed(1) + 's\n\n'
        + JSON.stringify(result.data, null, 2));
    }).catch(function (error) {
      finish('The request failed after ' + ((Date.now() - started) / 1000).toFixed(1) + 's.\n'
        + 'A hard cut-off here usually means the function duration cap.\n\n' + String(error));
    });
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    authmsg.textContent = '';
    post('/api/login', {
      username: document.getElementById('username').value,
      password: document.getElementById('password').value
    }).then(function (result) {
      if (result.status !== 200) {
        authmsg.textContent = (result.data && result.data.error) || 'Sign-in failed.';
        return;
      }
      document.getElementById('password').value = '';
      return refresh();
    }).catch(function () {
      authmsg.textContent = 'Sign-in request failed.';
    });
  });

  signout.addEventListener('click', function () {
    post('/api/logout').then(refresh);
  });

  check.addEventListener('click', function () {
    runAction(check, '/api/snow-check',
      'Checking the ServiceNow instance. Nothing is written and nothing is spent.');
  });

  match.addEventListener('click', function () {
    runAction(match, '/api/match-advisory',
      'Matching the worked advisory against the estate. No model call, no spend.');
  });

  runButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      var mode = button.getAttribute('data-mode');
      runButtons.forEach(function (b) { enable(b, false); });
      var started = Date.now();
      out.textContent = mode === 'apply'
        ? 'Recording a run: advisory, vulnerable items, qualification tasks and stages.'
        : 'Previewing the run. Nothing will be written.';

      post('/api/run-advisory', { mode: mode }).then(function (result) {
        var seconds = ((Date.now() - started) / 1000).toFixed(1);
        var head = result.status !== 200
          ? 'RUN FAILED. The server answered ' + result.status + ' after ' + seconds + 's.'
          : (mode === 'apply' ? 'Run recorded in ' : 'Preview in ') + seconds + 's.';
        out.textContent = head + String.fromCharCode(10, 10)
          + JSON.stringify(result.data, null, 2);
        render();
      }).catch(function (error) {
        out.textContent = 'The request failed after '
          + ((Date.now() - started) / 1000).toFixed(1) + 's.' + String.fromCharCode(10, 10) + String(error);
        render();
      });
    });
  });

  refresh();
  if (N && N.run) N.run({ interval: 120, blocks: 6 });
})();
