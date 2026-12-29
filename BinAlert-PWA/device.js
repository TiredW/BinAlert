
// ======================================================
// BIN ALERT - DEVICE MANAGEMENT
// Load AFTER script.js
// ======================================================

let binAlerts = [];
let seenAlerts = null;
let seenOwner = null;

const esc = v =>
    String(v ?? '').replace(/[&<>"']/g, c =>
        '&#' + c.charCodeAt(0) + ';'
    );


// ======================================================
// 1. LOAD DEVICES AND SENSOR READINGS
// ======================================================

async function loadDevices() {

    if (!user) return;

    // Get devices belonging to the logged-in user
    const { data: bins, error: binsError } =
        await supabaseClient
            .from('bins')
            .select('*')
            .eq('user_id', user.id)
            .not('device_code', 'is', null);

    if (binsError) {
        console.error('Device loading error:', binsError);
        toast('Unable to load devices: ' + binsError.message);
        return;
    }

    devices = bins || [];

    // Reset readings before fetching the latest values
    devices.forEach(bin => {
        bin.plastic = 0;
        bin.paper = 0;
        bin.cans = 0;
    });

    binAlerts = [];

    // If the account has no registered devices
    if (devices.length === 0) {
        $('banner').classList.add('hidden');
        $('bins').classList.add('hidden');
        $('overview-locations').classList.add('hidden');

        $$('.stat').forEach(el =>
            el.classList.add('hidden')
        );

        render();
        return;
    }

    // Get the bin IDs belonging to this account
    const binIDs = devices.map(bin => bin.bin_id);

    // Get latest sensor readings
    const { data: readings, error: readingsError } =
        await supabaseClient
            .from('bin_latest')
            .select('*')
            .in('bin_id', binIDs)
            .order('created_at', { ascending: false });

    if (readingsError) {
        console.error('Sensor readings error:', readingsError);
        toast('Unable to load sensor readings.');
    } else {

        // Keep only the newest reading for each category
        const processed = new Set();

        (readings || []).forEach(reading => {

            const bin = devices.find(
                d => Number(d.bin_id) === Number(reading.bin_id)
            );

            if (!bin) return;

            const category = String(
                reading.category || ''
            ).toLowerCase().trim();

            let key = category;

            if (category === 'can') key = 'cans';

            const validCategories = [
                'plastic',
                'paper',
                'cans'
            ];

            if (!validCategories.includes(key)) return;

            const readingKey = `${reading.bin_id}-${key}`;

            // Since readings are ordered newest first,
            // ignore older readings for the same category.
            if (processed.has(readingKey)) return;

            processed.add(readingKey);

            const fill = Number(reading.fill_percent);

            bin[key] = Number.isFinite(fill)
                ? Math.max(0, Math.min(100, fill))
                : 0;
        });
    }

    // Get alerts for the account's registered bins
    const { data: alerts, error: alertsError } =
        await supabaseClient
            .from('bin_alerts')
            .select('*')
            .in('bin_id', binIDs)
            .order('created_at', { ascending: false })
            .limit(20);

    if (alertsError) {
        console.error('Alerts loading error:', alertsError);
    } else {
        binAlerts = alerts || [];
    }

    // Show dashboard sections
    $('banner').classList.remove('hidden');
    $('bins').classList.remove('hidden');
    $('overview-locations').classList.add('hidden');

    $$('.stat').forEach(el =>
        el.classList.remove('hidden')
    );

    render();
}


// ======================================================
// 2. RENDER DASHBOARD
// ======================================================

function render() {

    if ($('app').classList.contains('hidden')) return;

    $('clock').textContent =
        new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit'
        });

    // Calculate statistics
    const levels = devices.flatMap(bin => [
        Number(bin.plastic) || 0,
        Number(bin.paper) || 0,
        Number(bin.cans) || 0
    ]);

    $('sFull').textContent =
        levels.filter(l => l >= FULL_AT).length;

    $('sWarn').textContent =
        levels.filter(l =>
            l >= WARN_AT && l < FULL_AT
        ).length;

    $('sAvg').textContent = levels.length
        ? Math.round(
            levels.reduce((a, b) => a + b, 0) /
            levels.length
        ) + '%'
        : '0%';

    $('sAlerts').textContent = binAlerts.length;

    $('banner').textContent = devices.length
        ? 'Live readings from your registered units.'
        : '';


    // Render device cards
    $('bins').innerHTML = devices.map(bin => {

        const connected = bin.last_seen &&
            (Date.now() - new Date(bin.last_seen).getTime()) < 60000;

        const status = connected
            ? 'Connected'
            : 'Not Connected';

        const statusColor = connected
            ? 'var(--ok)'
            : 'var(--full)';

        const lastSeen = bin.last_seen
            ? new Date(bin.last_seen).toLocaleString()
            : 'Never connected';

        const rows = Object.keys(NAME).map(key => {

            const value = Number(bin[key]) || 0;
            const statusInfo = st(value);

            return `
                <div class="sensor-item">
                    <p>
                        ${NAME[key]}:
                        <b style="color:${COL[key]}">
                            ${value}%
                        </b>
                        <span class="meta">
                            (${statusInfo.t})
                        </span>
                    </p>

                    <div style="
                        background:#ddd;
                        border-radius:6px;
                        height:10px;
                        overflow:hidden;
                        margin-bottom:14px;
                    ">
                        <div style="
                            width:${value}%;
                            height:10px;
                            border-radius:6px;
                            background:${COL[key]};
                        "></div>
                    </div>
                </div>
            `;
        }).join('');

        return `
            <div class="panel bin">

                <div class="top">
                    <h3>${esc(bin.bin_name)}</h3>

                    <span class="badge"
                        style="background:${statusColor}">
                        ${status}
                    </span>
                </div>

                <p>Location: ${esc(bin.location)}</p>

                <hr>

                <h4>Device Connection</h4>

                <p>
                    <span style="color:${statusColor}">●</span>
                    ${status}
                </p>

                <p class="meta">
                    Last connection: ${lastSeen}
                </p>

                <hr>

                <h4>Sensor Readings</h4>

                ${rows}

                <p class="meta">
                    Unit ${esc(bin.device_code)}
                </p>

                <div style="
                    display:flex;
                    gap:8px;
                    flex-wrap:wrap;
                    margin-top:12px;
                ">
                    <button class="sm"
                        data-edit="${bin.bin_id}">
                        Edit Device
                    </button>

                    <button class="sm"
                        data-remove="${bin.bin_id}"
                        style="background:#dc3545;color:white;">
                        Remove Device
                    </button>
                </div>

            </div>
        `;

    }).join('');


    // Render latest alerts
    $('latest').innerHTML = binAlerts.length

        ? binAlerts.map(alert => {

            const message = alert.alert_message ||
                `${alert.category || 'Bin'} alert`;

            const fill = Number(alert.fill_percent) || 0;

            const color = st(fill).c;

            const time = alert.created_at
                ? new Date(alert.created_at).toLocaleString()
                : '';

            return `
                <div class="alert">
                    <span class="ic"
                        style="background:${color}">
                    </span>

                    <div class="t">
                        ${esc(message)}
                        <br>
                        <small>${esc(time)}</small>
                    </div>
                </div>
            `;

        }).join('')

        : '<p class="meta">No alerts yet.</p>';
}


// ======================================================
// 3. REGISTER DEVICE
// Uses the secure Supabase RPC function
// add_device_to_account
// ======================================================

$('deviceForm').onsubmit = async e => {

    e.preventDefault();

    if (!user) {
        $('deviceErr').textContent =
            'Please log in first.';
        return;
    }

    const code = $('unitCode').value
        .trim().toUpperCase();

    const bin_name = $('deviceName').value.trim();

    const location = $('deviceLocation').value.trim();

    if (!code || !bin_name || !location) {
        $('deviceErr').textContent =
            'Please complete all fields.';
        return;
    }

    const submitButton =
        $('deviceForm').querySelector(
            'button[type="submit"]'
        );

    submitButton.disabled = true;

    $('deviceErr').textContent =
        'Registering device...';

    try {

        const { data, error } =
            await supabaseClient.rpc(
                'add_device_to_account',
                {
                    p_unit_code: code,
                    p_bin_name: bin_name,
                    p_location: location
                }
            );

        if (error) throw error;

        console.log('Registered bin ID:', data);

        $('deviceForm').reset();
        $('deviceErr').textContent = '';

        $('emptyState').classList.add('hidden');

        toast('Device registered successfully!');

        await loadDevices();

    } catch (error) {

        console.error('Registration error:', error);

        $('deviceErr').textContent =
            error.message || 'Unable to register device.';

    } finally {

        submitButton.disabled = false;
    }
};


// ======================================================
// 4. EDIT, REMOVE AND DISMISS BUTTONS
// ======================================================

document.addEventListener('click', async e => {

    const removeBtn = e.target.closest('[data-remove]');
    const editBtn = e.target.closest('[data-edit]');


    // REMOVE DEVICE
    if (removeBtn) {

        const binId = Number(removeBtn.dataset.remove);

        const bin = devices.find(
            d => Number(d.bin_id) === binId
        );

        if (!bin) return;

        const confirmed = confirm(
            `Are you sure you want to remove "${bin.bin_name}" from your account?`
        );

        if (!confirmed) return;

        removeBtn.disabled = true;

        try {

            const { error } = await supabaseClient.rpc(
                'remove_device',
                { p_bin_id: binId }
            );

            if (error) throw error;

            toast('Device removed successfully!');

            await loadDevices();

        } catch (error) {

            console.error('Remove device error:', error);

            toast(
                'Unable to remove device: ' + error.message
            );

            removeBtn.disabled = false;
        }

        return;
    }


    // EDIT DEVICE
    if (editBtn) {

        const bin = devices.find(
            d => String(d.bin_id) === editBtn.dataset.edit
        );

        if (!bin) return;

        const bin_name = prompt(
            'Enter new device name:',
            bin.bin_name
        )?.trim();

        if (!bin_name) return;

        const location = prompt(
            'Enter new location:',
            bin.location
        )?.trim();

        if (!location) return;

        try {

            const { error } = await supabaseClient
                .from('bins')
                .update({
                    bin_name,
                    location
                })
                .eq('bin_id', bin.bin_id)
                .eq('user_id', user.id);

            if (error) throw error;

            toast('Device updated successfully!');

            await loadDevices();

        } catch (error) {

            console.error('Edit device error:', error);

            toast('Unable to update device: ' + error.message);
        }

        return;
    }

});


// ======================================================
// 5. AUTOMATIC DASHBOARD REFRESH
// Refresh device readings every 5 seconds
// ======================================================

setInterval(() => {

    if (user && !$('app').classList.contains('hidden')) {
        loadDevices();
    }

}, 5000);
