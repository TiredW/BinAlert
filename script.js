const SUPABASE_URL = 'https://bhampchdpavfirneogxk.supabase.co';
const SUPABASE_KEY = 'sb_publishable_h4ufk6uIElNVD7Ug2muZUg_u3ueXXot';

const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_KEY
);

const $ = id => document.getElementById(id);
const $$ = s => [...document.querySelectorAll(s)];

const COL = {
  plastic: '#2f6fed',
  paper: '#f2b632',
  cans: '#e4572e'
};

const NAME = {
  plastic: 'Plastic',
  paper: 'Paper',
  cans: 'Cans'
};

const LOCS = [
  'Main entrance',
  'Cafeteria',
  'Library',
  'Parking lot'
];

const WARN_AT = 70;
const FULL_AT = 90;

let state = {
  bins: {
    plastic: 0,
    paper: 0,
    cans: 0
  },

  hist: {
    plastic: [],
    paper: [],
    cans: []
  },

  locs: LOCS.map(() => ({
  plastic: 0,
  paper: 0,
  cans: 0
})),

  alerts: [],

  set: {
    email: true,
    push: false,
    daily: true
  }
};

const st = l =>
  l >= FULL_AT
    ? { t: 'Full', c: 'var(--full)' }
    : l >= WARN_AT
      ? { t: 'Almost full', c: 'var(--warn)' }
      : { t: 'OK', c: 'var(--ok)' };


let mode = 'login';
let user = null;
let devices = [];

$('tabLogin').onclick = () => setMode('login');
$('tabSignup').onclick = () => setMode('signup');

function setMode(m) {
  mode = m;

  const s = m === 'signup';
$('forgotLink').style.display = s ? 'none' : 'block';
  $('tabLogin').classList.toggle('on', !s);
  $('tabSignup').classList.toggle('on', s);

  $('nameWrap').classList.toggle('hidden', !s);
  $('pw2Wrap').classList.toggle('hidden', !s);

  $('title').textContent =
    s ? 'Create your account' : 'Welcome back';

  $('submit').textContent =
    s ? 'Sign up' : 'Log in';

  $('err').textContent = '';
}

$('form').onsubmit = async e => {
  e.preventDefault();

  const email = $('email').value.trim().toLowerCase();
  const pw = $('pw').value;

  if (!/^\S+@\S+\.\S+$/.test(email)) {
    $('err').textContent = 'Enter a valid email.';
    return;
  }

  if (pw.length < 6) {
    $('err').textContent = 'Password needs at least 6 characters.';
    return;
  }

  try {
    $('submit').disabled = true;
    $('err').textContent = '';

    if (mode === 'signup') {
      const name = $('name').value.trim();

      if (!name) {
        $('err').textContent = 'Enter your name.';
        return;
      }

      if (pw !== $('pw2').value) {
        $('err').textContent = 'Passwords do not match.';
        return;
      }

      const { data, error } = await supabaseClient.auth.signUp({
        email: email,
        password: pw,
        options: {
          data: { full_name: name }
        }
      });

      if (error) throw error;

      if (data.session) {
        start(data.user);
      } else {
        $('err').textContent = 'Check your email to confirm registration.';
      }

    } else {
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email: email,
        password: pw
      });

      if (error) throw error;

      start(data.user);
    }

  } catch (error) {
    $('err').textContent = error.message;
  } finally {
    $('submit').disabled = false;
  }
};

async function start(u) {
  user = u;

  $('auth').classList.add('hidden');
  $('app').classList.remove('hidden');

  const name = u.user_metadata?.full_name || 'User';

  $('hello').textContent = 'Hello, ' + name;
  $('setMail').textContent = u.email;

  showPage('overview');

  await loadDevices();
}

async function loadDevices() {
  const { data, error } = await supabaseClient
    .from('bins')
    .select('*')
    .eq('user_id', user.id);

  if (error) {
    console.error(error);
    toast('Unable to load devices.');
    return;
  }

  devices = data || [];

  const hasDevices = devices.length > 0;


  $('banner').classList.toggle('hidden', !hasDevices);
  $('bins').classList.toggle('hidden', !hasDevices);
  $('overview-locations').classList.add('hidden');

  $$('.stat').forEach(el => {
    el.classList.toggle('hidden', !hasDevices);
  });

  render();
}

// Open Add Device popup
$('openAddDevice').addEventListener('click', () => {
  $('emptyState').classList.remove('hidden');
});

// Close Add Device popup
$('closeAddDevice').addEventListener('click', () => {
  $('emptyState').classList.add('hidden');
});

// Close popup when clicking outside the form
$('emptyState').addEventListener('click', (event) => {
  if (event.target === $('emptyState')) {
    $('emptyState').classList.add('hidden');
  }
});

function showPage(page) {
  // Show the selected page
  $$('.page').forEach(p => {
    p.classList.add('hidden');
  });

  const selectedPage = $('p-' + page);

  if (selectedPage) {
    selectedPage.classList.remove('hidden');
  }

  // Update active navigation button
  $$('.nav').forEach(b => {
    b.classList.toggle('on', b.dataset.p === page);
  });
}

$$('.nav').forEach(b => {
  b.onclick = () => showPage(b.dataset.p);
});


function toast(m) {
  const t = $('toast');

  t.textContent = m;
  t.classList.add('show');

  setTimeout(() => {
    t.classList.remove('show');
  }, 3000);
}

function pushAlert(k, l, quiet) {
  const s = st(l);

  if (s.t === 'OK') return;

  state.alerts.unshift({
    id: Date.now() + Math.random(),
    k,
    text: NAME[k] + ' container is ' +
      s.t.toLowerCase() + ' (' + l + '%)',
    c: s.c,
    time: new Date(),
    ack: false
  });

  if (!quiet) {
    toast(
      NAME[k] + ' container is ' + s.t.toLowerCase()
    );

    if (
      state.set.push &&
      window.Notification &&
      Notification.permission === 'granted'
    ) {
      new Notification('BinAlert', {
        body: NAME[k] + ' container is ' + s.t.toLowerCase()
      });
    }
  }
}

const ago = d => {
  const m = Math.round((Date.now() - d) / 60000);

  return m < 1 ? 'just now' : m + ' min ago';
};

function alertRow(a) {
  return `
    <div class="alert ${a.ack ? 'ack' : ''}">
      <span class="ic" style="background:${a.c}"></span>

      <div class="t">
        ${a.text}
        <br>
        <small>${ago(a.time)}</small>
      </div>

      ${
        a.ack
          ? ''
          : `<button class="sm" data-ack="${a.id}">Dismiss</button>`
      }
    </div>
  `;
}



function render() {
  if ($('app').classList.contains('hidden')) return;

  $('clock').textContent = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit'
  });

  // No registered devices
  if (devices.length === 0) {
    $('sFull').textContent = '0';
    $('sWarn').textContent = '0';
    $('sAvg').textContent = '0%';
    $('sAlerts').textContent = '0';

    $('bins').innerHTML = '';
    $('latest').innerHTML = '<p class="meta">No alerts yet.</p>';
    $('locs').innerHTML = '';
    $('banner').textContent = '';

    return;
  }

  
  // Display registered devices and connection information
  $('bins').innerHTML = devices.map(bin => {
    const connected = bin.last_seen &&
      (Date.now() - new Date(bin.last_seen).getTime()) < 60000;

    const status = connected ? 'Connected' : 'Not Connected';
    const statusColor = connected ? 'var(--ok)' : 'var(--full)';

    const lastSeen = bin.last_seen
      ? new Date(bin.last_seen).toLocaleString()
      : 'Never connected';

    return `
      <div class="panel bin">
        <div class="top">
          <h3>${bin.bin_name}</h3>
          <span class="badge" style="background:${statusColor}">
            ${status}
          </span>
        </div>

        <p>Location: ${bin.location}</p>

        <hr>

        <h4>Device Connection</h4>
        <p>
          <span style="color:${statusColor}">●</span>
          ${status}
        </p>

        <p class="meta">Last connection: ${lastSeen}</p>

        <p class="meta">
          Sensor readings will appear when available.
        </p>

        <button class="sm edit-device" data-id="${bin.bin_id}">
          Edit Device
        </button>
      </div>
    `;
  }).join('');

  // Edit device functionality
  $$('.edit-device').forEach(button => {
    button.onclick = async () => {
      const bin = devices.find(
        item => String(item.bin_id) === button.dataset.id
      );

      if (!bin) return;

      const newName = prompt('Enter new device name:', bin.bin_name);
      if (newName === null) return;

      const newLocation = prompt('Enter new location:', bin.location);
      if (newLocation === null) return;

      if (!newName.trim() || !newLocation.trim()) {
        toast('Please complete both fields.');
        return;
      }

      const { error } = await supabaseClient
        .from('bins')
        .update({
          bin_name: newName.trim(),
          location: newLocation.trim()
        })
        .eq('bin_id', bin.bin_id)
        .eq('user_id', user.id);

      if (error) {
        console.error(error);
        toast('Unable to update device.');
        return;
      }

      toast('Device updated successfully!');
      await loadDevices();
    };
  });


  // Keep statistics at zero until readings are available
  $('sFull').textContent = '0';
  $('sWarn').textContent = '0';
  $('sAvg').textContent = '0%';
  $('sAlerts').textContent = '0';

  $('banner').textContent =
    'Device connection status is displayed below. Sensor readings will appear when available.';

  $('latest').innerHTML = '<p class="meta">No alerts yet.</p>';
  $('locs').innerHTML = '';
}



$$('.switch').forEach(s => {
  const k = s.dataset.k;

  s.classList.toggle('on', state.set[k]);

  s.onclick = () => {
    state.set[k] = !state.set[k];

    s.classList.toggle('on', state.set[k]);

    if (
      k === 'push' &&
      state.set.push &&
      window.Notification
    ) {
      Notification.requestPermission();
    }
  };
});


async function initializeApp() {
  const { data, error } = await supabaseClient.auth.getSession();

  if (error) {
    console.error(error.message);
  }

  if (data.session) {
    start(data.session.user);
  } else {
    $('auth').classList.remove('hidden');
    $('app').classList.add('hidden');
  }
}
initializeApp();

$('logoutBtn').addEventListener('click', async () => {
  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    toast('Unable to log out.');
    console.error(error);
    return;
  }

  user = null;
  devices = [];

  $('app').classList.add('hidden');
  $('auth').classList.remove('hidden');

  $('form').reset();
  setMode('login');
});
