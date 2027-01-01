/* Chat_System.js
   Minecraft-style chat and slash-command console.
   T opens chat, the backquote (~) key opens it prefilled with "/", Enter sends,
   Escape closes, and Up/Down browse sent chat/command history (or move through
   the command suggestion popup while it is open).
*/

(function () {
    'use strict';

    const PLAYER_NAME = 'Player';
    const PLAYER_FACE = 'assests/images/Blanck_Canvas/Global_Sprites/BOB.webp';
    const MAX_MESSAGES = 100;
    const MAX_HISTORY = 100;
    const IDLE_DELAY_MS = 8000;

    let initialized = false;
    let chatOpen = false;
    let chatContainer = null;
    let chatLog = null;
    let chatInput = null;
    let chatSuggestions = null;
    let commandSuggestionOptions = [];
    let commandSuggestionContext = null;
    let commandSuggestionIndex = 0;
    let idleTimer = null;
    let messageHistory = [];
    let historyIndex = -1;
    let draftBeforeHistory = '';
    // History recall sets this so recalled slash commands don't reopen the popup
    // (and steal the arrow keys) until the player edits the input again.
    let suppressCommandSuggestions = false;

    window.isChatOpen = false;

    function isEditableTarget(target) {
        return !!(target && (
            target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable
        ));
    }

    function canOpenChat() {
        if (!window.isLandscape || window.isUIHidden) return false;
        if (!window.isGameBooted || window.isWaitingForStartInput) return false;
        return !!window.isPlayerControlEnabled;
    }

    function clearMovementInput() {
        // Release held gameplay keys while typing, but leave velocity intact so
        // existing motion continues under normal physics instead of pausing.
        if (window.keysPressed) {
            Object.keys(window.keysPressed).forEach(function (key) {
                window.keysPressed[key] = false;
            });
        }
    }

    function scheduleIdle() {
        if (!chatContainer) return;
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(function () {
            idleTimer = null;
            if (!chatOpen) chatContainer.classList.add('is-idle');
        }, IDLE_DELAY_MS);
    }

    function touchActivity() {
        if (!chatContainer) return;
        chatContainer.classList.remove('is-idle');
        if (idleTimer) {
            clearTimeout(idleTimer);
            idleTimer = null;
        }
        if (!chatOpen) scheduleIdle();
    }

    function scrollLogToBottom() {
        if (chatLog) chatLog.scrollTop = chatLog.scrollHeight;
    }

    // The top end of a full, scrollable log fades to transparent at the edge
    // over roughly 3.2 rows; everything below the fade span stays fully opaque.
    const TOP_FADE_MIN_OPACITY = 0;
    const TOP_FADE_SPAN_ROWS = 3.226;

    function updateLogFade() {
        if (!chatLog) return;
        const rows = chatLog.children;
        if (!rows.length) return;
        const overflowing = chatLog.scrollHeight > chatLog.clientHeight + 1;
        if (!overflowing) {
            for (let i = 0; i < rows.length; i++) rows[i].style.opacity = '';
            return;
        }
        const logTop = chatLog.getBoundingClientRect().top;
        const rowHeight = rows[0].getBoundingClientRect().height || 30;
        const fadeSpan = Math.max(rowHeight * TOP_FADE_SPAN_ROWS, 1);
        for (let i = 0; i < rows.length; i++) {
            const rect = rows[i].getBoundingClientRect();
            const center = rect.top + rect.height / 2 - logTop;
            const t = Math.min(1, Math.max(0, center / fadeSpan));
            const opacity = TOP_FADE_MIN_OPACITY + (1 - TOP_FADE_MIN_OPACITY) * t;
            rows[i].style.opacity = opacity.toFixed(3);
        }
    }

    function appendRow(row) {
        if (!chatLog) return;
        chatLog.appendChild(row);
        while (chatLog.children.length > MAX_MESSAGES) {
            chatLog.removeChild(chatLog.firstElementChild);
        }
        scrollLogToBottom();
        updateLogFade();
        touchActivity();
    }

    // --- Minecraft-style text formatting & link parsing --------------------

    const MC_COLORS = {
        '0': '#000000',
        '1': '#0000AA',
        '2': '#00AA00',
        '3': '#00AAAA',
        '4': '#AA0000',
        '5': '#AA00AA',
        '6': '#FFAA00',
        '7': '#AAAAAA',
        '8': '#555555',
        '9': '#5555FF',
        'a': '#55FF55',
        'b': '#55FFFF',
        'c': '#FF5555',
        'd': '#FF55FF',
        'e': '#FFFF55',
        'f': '#FFFFFF'
    };
    const MC_CODE_RE = /^[0-9a-fk-or]$/i;
    const OBFUSCATED_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let obfuscationTimer = null;

    function createTextStyle() {
        return {
            color: null,
            bold: false,
            italic: false,
            underline: false,
            strike: false,
            obfuscated: false
        };
    }

    function applyMinecraftCode(style, rawCode) {
        const code = String(rawCode).toLowerCase();
        if (MC_COLORS[code]) {
            style.color = MC_COLORS[code];
            style.bold = false;
            style.italic = false;
            style.underline = false;
            style.strike = false;
            style.obfuscated = false;
        } else if (code === 'l') {
            style.bold = true;
        } else if (code === 'o') {
            style.italic = true;
        } else if (code === 'n') {
            style.underline = true;
        } else if (code === 'm') {
            style.strike = true;
        } else if (code === 'k') {
            style.obfuscated = true;
        } else if (code === 'r') {
            style.color = null;
            style.bold = false;
            style.italic = false;
            style.underline = false;
            style.strike = false;
            style.obfuscated = false;
        }
    }

    function isPlainTextStyle(style) {
        return !style.color && !style.bold && !style.italic &&
            !style.underline && !style.strike && !style.obfuscated;
    }

    function scrambleObfuscatedText(text) {
        let result = '';
        for (let i = 0; i < text.length; i++) {
            const ch = text.charAt(i);
            if (/\s/.test(ch)) {
                result += ch;
            } else {
                result += OBFUSCATED_GLYPHS.charAt(Math.floor(Math.random() * OBFUSCATED_GLYPHS.length));
            }
        }
        return result;
    }

    function refreshObfuscatedText() {
        if (!chatLog) return;
        const nodes = chatLog.querySelectorAll('.mc-obfuscated');
        if (!nodes.length) {
            if (obfuscationTimer) {
                clearInterval(obfuscationTimer);
                obfuscationTimer = null;
            }
            return;
        }
        for (let i = 0; i < nodes.length; i++) {
            const original = nodes[i].getAttribute('data-text') || '';
            nodes[i].textContent = scrambleObfuscatedText(original);
        }
    }

    function ensureObfuscationTicker() {
        if (obfuscationTimer) return;
        obfuscationTimer = setInterval(refreshObfuscatedText, 55);
    }

    function trimUrlTail(raw) {
        let display = raw;
        while (display.length > 0) {
            const last = display.charAt(display.length - 1);
            if (/[.,!?;:'"]/.test(last)) {
                display = display.slice(0, -1);
                continue;
            }
            if (last === ')' || last === ']' || last === '}') {
                const open = last === ')' ? '(' : (last === ']' ? '[' : '{');
                const opens = (display.split(open).length - 1);
                const closes = (display.split(last).length - 1);
                if (closes > opens) {
                    display = display.slice(0, -1);
                    continue;
                }
            }
            break;
        }
        return display;
    }

    function matchUrlAt(text, index) {
        const ch = text.charAt(index);
        if (ch !== 'h' && ch !== 'H' && ch !== 'w' && ch !== 'W') return null;
        const match = text.slice(index).match(/^(?:https?:\/\/|www\.)[^\s<>"']+/i);
        if (!match) return null;
        const display = trimUrlTail(match[0]);
        if (!display) return null;
        const prefixMatch = display.match(/^(?:https?:\/\/|www\.)/i);
        if (!prefixMatch || display.length <= prefixMatch[0].length) return null;
        let href = display;
        if (/^www\./i.test(href)) href = 'https://' + href;
        try {
            const parsed = new URL(href);
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
            href = parsed.href;
        } catch (e) {
            return null;
        }
        return { display: display, href: href, length: display.length };
    }

    function isMinecraftCodeAt(text, index, previousWasFormat) {
        const ch = text.charAt(index);
        let allowed = false;
        if (ch === '\u00A7') {
            allowed = true;
        } else if (ch === '&') {
            // Allow & codes without eating URL query separators or words like R&B.
            const previous = index > 0 ? text.charAt(index - 1) : '';
            allowed = index === 0 || previousWasFormat || !previous || /[\s([{<]/.test(previous);
        }
        if (!allowed) return null;
        const code = text.charAt(index + 1);
        return code && MC_CODE_RE.test(code) ? code : null;
    }

    function tokenizeChatText(text) {
        const source = String(text == null ? '' : text);
        const runs = [];
        const style = createTextStyle();
        let buffer = '';
        let index = 0;
        let previousWasFormat = false;

        function flushText() {
            if (!buffer) return;
            runs.push({ type: 'text', text: buffer, style: Object.assign({}, style) });
            buffer = '';
        }

        while (index < source.length) {
            const code = isMinecraftCodeAt(source, index, previousWasFormat);
            if (code) {
                flushText();
                applyMinecraftCode(style, code);
                index += 2;
                previousWasFormat = true;
                continue;
            }
            const link = matchUrlAt(source, index);
            if (link) {
                flushText();
                runs.push({
                    type: 'link',
                    text: link.display,
                    url: link.href,
                    style: Object.assign({}, style)
                });
                index += link.length;
                previousWasFormat = false;
                continue;
            }
            buffer += source.charAt(index);
            index++;
            previousWasFormat = false;
        }
        flushText();
        return runs;
    }

    function applyChatRunStyle(element, style) {
        if (style.color) element.style.color = style.color;
        if (style.bold) element.style.fontWeight = 'bold';
        if (style.italic) element.style.fontStyle = 'italic';
        const decorations = [];
        if (style.underline) decorations.push('underline');
        if (style.strike) decorations.push('line-through');
        if (decorations.length) element.style.textDecorationLine = decorations.join(' ');
    }

    function setChatRunContent(element, run) {
        if (run.style.obfuscated) {
            element.classList.add('mc-obfuscated');
            element.setAttribute('data-text', run.text);
            element.textContent = scrambleObfuscatedText(run.text);
            ensureObfuscationTicker();
        } else {
            element.textContent = run.text;
        }
    }

    function renderChatText(container, text) {
        const runs = tokenizeChatText(text);
        if (!runs.length) {
            container.textContent = '';
            return;
        }
        if (runs.length === 1 && runs[0].type === 'text' && isPlainTextStyle(runs[0].style)) {
            container.textContent = runs[0].text;
            return;
        }
        const fragment = document.createDocumentFragment();
        for (let i = 0; i < runs.length; i++) {
            const run = runs[i];
            if (run.type === 'link') {
                const link = document.createElement('a');
                link.className = 'chat-link';
                // Keep navigation behind the in-game confirmation prompt.
                link.href = '#';
                link.setAttribute('data-url', run.url);
                link.title = run.url;
                link.rel = 'noopener noreferrer';
                applyChatRunStyle(link, run.style);
                setChatRunContent(link, run);
                fragment.appendChild(link);
            } else if (isPlainTextStyle(run.style)) {
                fragment.appendChild(document.createTextNode(run.text));
            } else {
                const span = document.createElement('span');
                span.className = 'chat-format';
                applyChatRunStyle(span, run.style);
                setChatRunContent(span, run);
                fragment.appendChild(span);
            }
        }
        container.replaceChildren(fragment);
    }

    function addPlayerMessage(text) {
        const row = document.createElement('div');
        row.className = 'chat-message chat-message-player';

        const face = document.createElement('img');
        face.className = 'chat-face';
        face.src = PLAYER_FACE;
        face.alt = '';
        face.draggable = false;

        const sender = document.createElement('span');
        sender.className = 'chat-sender';
        sender.textContent = PLAYER_NAME;

        const content = document.createElement('span');
        content.className = 'chat-text';
        renderChatText(content, text);

        row.appendChild(face);
        row.appendChild(sender);
        row.appendChild(content);
        appendRow(row);
    }

    function addSystemMessage(text, tone) {
        const row = document.createElement('div');
        row.className = 'chat-message chat-message-system chat-system-' + (tone || 'info');

        const content = document.createElement('span');
        content.className = 'chat-text';
        renderChatText(content, text);

        row.appendChild(content);
        appendRow(row);
    }

    // --- External link confirmation ----------------------------------------

    let pendingLinkUrl = null;
    let pendingLinkAnnouncement = null;

    function isSafeExternalHttpUrl(url) {
        try {
            const parsed = new URL(String(url));
            return parsed.protocol === 'http:' || parsed.protocol === 'https:';
        } catch (e) {
            return false;
        }
    }

    function closePendingLinkAnnouncement() {
        if (pendingLinkAnnouncement && typeof pendingLinkAnnouncement.close === 'function') {
            pendingLinkAnnouncement.close();
        }
        pendingLinkAnnouncement = null;
        pendingLinkUrl = null;
    }

    function openExternalLink(url) {
        if (!isSafeExternalHttpUrl(url)) return false;
        try {
            const opened = window.open(url, '_blank', 'noopener,noreferrer');
            if (opened) {
                try { opened.opener = null; } catch (e) { /* ignore */ }
            }
            return true;
        } catch (e) {
            return false;
        }
    }

    function requestExternalLink(url) {
        if (!isSafeExternalHttpUrl(url)) return;
        // The confirmation stays until the player presses Proceed or Cancel.
        if (pendingLinkAnnouncement && pendingLinkAnnouncement.element &&
            pendingLinkAnnouncement.element.isConnected) {
            return;
        }
        closePendingLinkAnnouncement();
        pendingLinkUrl = url;

        const createAnnouncement = window.createAnnouncement;
        if (typeof createAnnouncement !== 'function') {
            openExternalLink(url);
            pendingLinkUrl = null;
            return;
        }

        pendingLinkAnnouncement = createAnnouncement({
            text: 'You are leaving the game to another website. Are you sure you want to proceed?',
            detail: url,
            imageUrl: 'assests/images/Blanck_Canvas/Global_Sprites/Error.webp',
            persistent: true,
            actions: [
                {
                    label: 'Proceed',
                    primary: true,
                    onClick: function () {
                        openExternalLink(url);
                        pendingLinkUrl = null;
                        pendingLinkAnnouncement = null;
                    }
                },
                {
                    label: 'Cancel',
                    onClick: function () {
                        pendingLinkUrl = null;
                        pendingLinkAnnouncement = null;
                    }
                }
            ]
        });
    }

    function onChatLogClick(event) {
        if (!chatLog) return;
        const target = event.target;
        const link = target && target.closest ? target.closest('.chat-link[data-url]') : null;
        if (!link || !chatLog.contains(link)) return;
        event.preventDefault();
        event.stopPropagation();
        const url = link.getAttribute('data-url');
        if (url) requestExternalLink(url);
    }

    // --- Commands -----------------------------------------------------------

    const HELP_OVERVIEW = [
        '/help [command] - Show this help',
        '/tp <x> <y> <z> - Teleport (use ~ for relative, e.g. /tp ~ ~5 ~)',
        '/spawn - Teleport back to spawn',
        '/where - Show your coordinates',
        '/fly [on|off] - Toggle flight',
        '/noclip [on|off] - Toggle NoClip (Dev Mode only)',
        '/chunks [on|off] - Toggle chunk visualiser (Dev Mode only)',
        '/lods [on|off] - Toggle LOD visualiser (Dev Mode only)',
        '/clear - Clear chat'
    ];

    const HELP_DETAILS = {
        help: 'Usage: /help [command] - Show the command list or details for one command.',
        tp: 'Usage: /tp <x> <y> <z> - Teleport to coordinates. Use ~ for relative values, e.g. /tp ~ ~5 ~. Alias: /teleport.',
        clear: 'Usage: /clear - Clear all chat messages.',
        where: 'Usage: /where - Show your current coordinates and facing. Alias: /pos.',
        spawn: 'Usage: /spawn - Teleport back to the spawn point (0, 5, 0).',
        fly: 'Usage: /fly [on|off] - Toggle flight, or turn it on/off.',
        noclip: 'Usage: /noclip [on|off] - Toggle NoClip (requires Dev Mode, F3).',
        chunks: 'Usage: /chunks [on|off] - Toggle the cubic chunk visualiser (requires Dev Mode, F3).',
        lods: 'Usage: /lods [on|off] - Toggle the LOD boundary visualiser (requires Dev Mode, F3).'
    };

    const ALIASES = {
        teleport: 'tp',
        pos: 'where',
        coords: 'where',
        '?': 'help'
    };

    const SUGGESTION_CANDIDATES = [
        'help', 'tp', 'teleport', 'clear', 'where', 'pos', 'spawn', 'fly', 'noclip', 'chunks', 'lods'
    ];

    const COMMAND_SUGGESTION_ENTRIES = [
        { value: 'help', detail: 'Show the command list or command details' },
        { value: 'tp', detail: 'Teleport to coordinates (use ~ for relative)' },
        { value: 'spawn', detail: 'Teleport back to spawn' },
        { value: 'where', detail: 'Show your coordinates and facing' },
        { value: 'fly', detail: 'Toggle flight' },
        { value: 'noclip', detail: 'Toggle NoClip (requires Dev Mode)' },
        { value: 'chunks', detail: 'Toggle chunk visualiser (requires Dev Mode)' },
        { value: 'lods', detail: 'Toggle LOD visualiser (requires Dev Mode)' },
        { value: 'clear', detail: 'Clear all chat messages' }
    ];

    const COMMAND_ALIAS_SUGGESTION_ENTRIES = [
        { value: 'teleport', detail: 'Alias for /tp' },
        { value: 'pos', detail: 'Alias for /where' },
        { value: 'coords', detail: 'Alias for /where' },
        { value: '?', detail: 'Alias for /help' }
    ];

    function levenshtein(a, b) {
        const rows = a.length + 1;
        const cols = b.length + 1;
        let previous = new Array(cols);
        let current = new Array(cols);
        for (let j = 0; j < cols; j++) previous[j] = j;
        for (let i = 1; i < rows; i++) {
            current[0] = i;
            for (let j = 1; j < cols; j++) {
                const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
                current[j] = Math.min(
                    previous[j] + 1,
                    current[j - 1] + 1,
                    previous[j - 1] + cost
                );
            }
            const swap = previous;
            previous = current;
            current = swap;
        }
        return previous[cols - 1];
    }

    function suggestCommand(name) {
        const query = String(name || '').toLowerCase().replace(/^\//, '');
        if (!query) return null;
        let best = null;
        let bestDistance = Infinity;
        for (let i = 0; i < SUGGESTION_CANDIDATES.length; i++) {
            const candidate = SUGGESTION_CANDIDATES[i];
            const distance = levenshtein(query, candidate);
            if (distance < bestDistance ||
                (distance === bestDistance && best !== null && candidate.length < best.length)) {
                best = candidate;
                bestDistance = distance;
            }
        }
        const threshold = query.length <= 2 ? 1 : 2;
        if (best && bestDistance <= threshold) return best;
        return null;
    }

    function unknownCommandMessage(name) {
        const cleaned = String(name || '').replace(/^\//, '');
        const suggestion = suggestCommand(cleaned);
        let message = "Unknown command '/" + cleaned + "'.";
        if (suggestion) message += " Did you mean '/" + suggestion + "'?";
        message += ' Type /help for a list of commands.';
        addSystemMessage(message, 'error');
    }

    function parseOnOffArg(arg) {
        const value = String(arg).toLowerCase();
        if (value === 'on' || value === 'true' || value === '1') return true;
        if (value === 'off' || value === 'false' || value === '0') return false;
        return null;
    }

    function toggleDevVisualizer(args, field, label, usage) {
        if (args.length > 1) {
            addSystemMessage('Usage: ' + usage, 'error');
            return;
        }
        if (!window.isDevMode) {
            addSystemMessage(label + ' requires Dev Mode. Press F3 to enable Dev Mode first.', 'error');
            return;
        }
        const settings = window.gameSettings || (window.gameSettings = {});
        let target;
        if (args.length === 0) {
            target = !settings[field];
        } else {
            target = parseOnOffArg(args[0]);
            if (target === null) {
                addSystemMessage("Invalid option '" + args[0] + "'. Usage: " + usage, 'error');
                return;
            }
        }
        if (target === !!settings[field]) {
            addSystemMessage(label + ' is already ' + (target ? 'on' : 'off') + '.', 'info');
            return;
        }
        settings[field] = target;
        if (window.saveSettings) window.saveSettings();
        if (window.updateGroundDebugVisuals) window.updateGroundDebugVisuals();
        addSystemMessage(label + ' ' + (target ? 'enabled' : 'disabled') + '.', 'success');
    }

    function parseCoordinate(token, base) {
        const value = String(token);
        if (value === '~') return { ok: true, value: base };
        let match = value.match(/^~([+-]?(?:\d+(?:\.\d*)?|\.\d+))$/);
        if (match) {
            const offset = Number(match[1]);
            const result = base + offset;
            return { ok: isFinite(result), value: result };
        }
        if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) {
            const result = Number(value);
            return { ok: isFinite(result), value: result };
        }
        return { ok: false };
    }

    function formatCoordinate(value) {
        if (!isFinite(value)) return '0';
        return String(Math.round(value * 100) / 100);
    }

    function teleportPlayer(x, y, z, resetView) {
        const cam = window.camera;
        if (!cam || !cam.position) return false;
        cam.position.set(x, y, z);
        if (window.applyWorldBorderNudge) {
            window.applyWorldBorderNudge(cam.position);
        } else {
            const border = 1000000;
            const nudge = 8;
            if (cam.position.x > border) cam.position.x = border - nudge;
            else if (cam.position.x < -border) cam.position.x = -border + nudge;
            if (cam.position.y > border) cam.position.y = border - nudge;
            else if (cam.position.y < -border) cam.position.y = -border + nudge;
            if (cam.position.z > border) cam.position.z = border - nudge;
            else if (cam.position.z < -border) cam.position.z = -border + nudge;
        }
        if (window.player && window.player.velocity && window.player.velocity.set) {
            window.player.velocity.set(0, 0, 0);
        }
        if (window.player) window.player.onGround = false;
        if (resetView) {
            window.cameraYaw = 0;
            window.cameraPitch = 0;
            cam.rotation.order = 'YXZ';
            cam.rotation.set(0, 0, 0, 'YXZ');
        }
        return true;
    }

    const COMMANDS = {
        help: function (args) {
            if (args.length > 1) {
                addSystemMessage('Usage: /help [command]', 'error');
                return;
            }
            if (args.length === 1) {
                const query = args[0].replace(/^\//, '').toLowerCase();
                const key = ALIASES[query] || (COMMANDS[query] ? query : null);
                if (!key) {
                    unknownCommandMessage(args[0].replace(/^\//, ''));
                    return;
                }
                addSystemMessage(HELP_DETAILS[key], 'info');
                return;
            }
            for (let i = 0; i < HELP_OVERVIEW.length; i++) {
                addSystemMessage(HELP_OVERVIEW[i], 'info');
            }
        },
        tp: function (args) {
            const usage = 'Usage: /tp <x> <y> <z> - Use ~ for relative values, e.g. /tp ~ ~5 ~.';
            if (args.length < 3) {
                addSystemMessage('Too few arguments. ' + usage, 'error');
                return;
            }
            if (args.length > 3) {
                addSystemMessage('Too many arguments. ' + usage, 'error');
                return;
            }
            const cam = window.camera;
            if (!cam || !cam.position) {
                addSystemMessage('Teleport failed: player position is unavailable.', 'error');
                return;
            }
            const axes = ['x', 'y', 'z'];
            const base = {
                x: cam.position.x,
                y: cam.position.y,
                z: cam.position.z
            };
            const values = {};
            for (let i = 0; i < axes.length; i++) {
                const axis = axes[i];
                const parsed = parseCoordinate(args[i], base[axis]);
                if (!parsed.ok) {
                    addSystemMessage(
                        "Invalid " + axis.toUpperCase() + " coordinate '" + args[i] + "'. Use a number or ~ (for relative).",
                        'error'
                    );
                    return;
                }
                values[axis] = parsed.value;
            }
            teleportPlayer(values.x, values.y, values.z, false);
            addSystemMessage(
                'Teleported to ' + formatCoordinate(cam.position.x) + ', ' +
                formatCoordinate(cam.position.y) + ', ' + formatCoordinate(cam.position.z) + '.',
                'success'
            );
        },
        clear: function (args) {
            if (args.length > 0) {
                addSystemMessage('Usage: /clear', 'error');
                return;
            }
            if (chatLog) chatLog.replaceChildren();
        },
        where: function (args) {
            if (args.length > 0) {
                addSystemMessage('Usage: /where', 'error');
                return;
            }
            const cam = window.camera;
            if (!cam || !cam.position) {
                addSystemMessage('Position is unavailable right now.', 'error');
                return;
            }
            const yaw = (window.cameraYaw || 0) * 180 / Math.PI;
            const pitch = (window.cameraPitch || 0) * 180 / Math.PI;
            addSystemMessage(
                'Position: X ' + cam.position.x.toFixed(2) +
                ', Y ' + cam.position.y.toFixed(2) +
                ', Z ' + cam.position.z.toFixed(2) +
                ' | Yaw ' + yaw.toFixed(1) + ' Pitch ' + pitch.toFixed(1),
                'info'
            );
        },
        spawn: function (args) {
            if (args.length > 0) {
                addSystemMessage('Usage: /spawn', 'error');
                return;
            }
            if (!teleportPlayer(0, 5, 0, true)) {
                addSystemMessage('Teleport failed: player position is unavailable.', 'error');
                return;
            }
            addSystemMessage('Teleported to spawn (0, 5, 0).', 'success');
        },
        fly: function (args) {
            if (args.length > 1) {
                addSystemMessage('Usage: /fly [on|off]', 'error');
                return;
            }
            let target;
            if (args.length === 0) {
                target = !window.isFlying;
            } else {
                target = parseOnOffArg(args[0]);
                if (target === null) {
                    addSystemMessage("Invalid option '" + args[0] + "'. Usage: /fly [on|off]", 'error');
                    return;
                }
            }
            if (target === !!window.isFlying) {
                addSystemMessage('Flight is already ' + (target ? 'on' : 'off') + '.', 'info');
                return;
            }
            if (!window.setFlying) {
                addSystemMessage('Flight is not available right now.', 'error');
                return;
            }
            window.setFlying(target);
            addSystemMessage('Flight ' + (target ? 'enabled' : 'disabled') + '.', 'success');
        },
        noclip: function (args) {
            if (args.length > 1) {
                addSystemMessage('Usage: /noclip [on|off]', 'error');
                return;
            }
            let target;
            if (args.length === 0) {
                target = !window.isNoClipActive;
            } else {
                target = parseOnOffArg(args[0]);
                if (target === null) {
                    addSystemMessage("Invalid option '" + args[0] + "'. Usage: /noclip [on|off]", 'error');
                    return;
                }
            }
            if (target && !window.isDevMode) {
                addSystemMessage('NoClip requires Dev Mode. Press F3 to enable Dev Mode first.', 'error');
                return;
            }
            if (target === !!window.isNoClipActive) {
                addSystemMessage('NoClip is already ' + (target ? 'on' : 'off') + '.', 'info');
                return;
            }
            if (!window.setNoClip) {
                addSystemMessage('NoClip is not available right now.', 'error');
                return;
            }
            window.setNoClip(target);
            addSystemMessage('NoClip ' + (target ? 'enabled' : 'disabled') + '.', 'success');
        },
        chunks: function (args) {
            toggleDevVisualizer(args, 'showChunks', 'Chunk visualiser', '/chunks [on|off]');
        },
        lods: function (args) {
            toggleDevVisualizer(args, 'showLODs', 'LOD visualiser', '/lods [on|off]');
        }
    };

    function executeCommand(raw) {
        const body = raw.slice(1).trim();
        if (!body) {
            addSystemMessage('Type a command after "/". Use /help to list commands.', 'error');
            return;
        }
        const match = body.match(/^(\S+)(?:\s+([\s\S]*))?$/);
        const enteredName = match ? match[1] : body;
        const argString = match && match[2] ? match[2].trim() : '';
        const args = argString ? argString.split(/\s+/) : [];
        const lowerName = enteredName.toLowerCase();
        const key = ALIASES[lowerName] || (COMMANDS[lowerName] ? lowerName : null);
        if (!key) {
            unknownCommandMessage(enteredName);
            return;
        }
        COMMANDS[key](args);
    }

    // --- Input handling -----------------------------------------------------

    function rememberHistory(text) {
        if (!text) return;
        if (messageHistory[messageHistory.length - 1] !== text) {
            messageHistory.push(text);
            if (messageHistory.length > MAX_HISTORY) messageHistory.shift();
        }
        historyIndex = -1;
        draftBeforeHistory = '';
    }

    function setCaretToEnd() {
        const end = chatInput.value.length;
        try {
            chatInput.setSelectionRange(end, end);
        } catch (e) { }
    }

    function browseHistory(direction) {
        if (!messageHistory.length) return false;
        if (direction < 0) {
            if (historyIndex === -1) {
                draftBeforeHistory = chatInput.value;
                historyIndex = messageHistory.length;
            }
            if (historyIndex > 0) historyIndex--;
            chatInput.value = messageHistory[historyIndex];
            setCaretToEnd();
            suppressCommandSuggestions = true;
            updateCommandSuggestions();
            return true;
        }
        if (historyIndex === -1) return false;
        if (historyIndex < messageHistory.length - 1) {
            historyIndex++;
            chatInput.value = messageHistory[historyIndex];
        } else {
            historyIndex = -1;
            chatInput.value = draftBeforeHistory;
        }
        setCaretToEnd();
        suppressCommandSuggestions = true;
        updateCommandSuggestions();
        return true;
    }

    // --- Command suggestion popup ------------------------------------------

    function parseCommandSuggestionInput(value) {
        if (typeof value !== 'string' || value.charAt(0) !== '/') return null;
        const body = value.slice(1);
        const tokens = [];
        const tokenRe = /\S+/g;
        let match;
        while ((match = tokenRe.exec(body))) {
            tokens.push({
                text: match[0],
                start: match.index + 1,
                end: match.index + 1 + match[0].length
            });
        }
        if (!body || /\s$/.test(body)) {
            return {
                tokens: tokens,
                tokenIndex: tokens.length,
                currentText: '',
                currentStart: value.length,
                currentEnd: value.length
            };
        }
        const last = tokens[tokens.length - 1];
        return {
            tokens: tokens,
            tokenIndex: tokens.length - 1,
            currentText: last.text,
            currentStart: last.start,
            currentEnd: last.end
        };
    }

    function getCommandArgumentSuggestions(commandKey, argIndex, hasQuery) {
        if (commandKey === 'help') {
            if (argIndex !== 0) return [];
            return hasQuery
                ? COMMAND_SUGGESTION_ENTRIES.concat(COMMAND_ALIAS_SUGGESTION_ENTRIES)
                : COMMAND_SUGGESTION_ENTRIES;
        }
        if (commandKey === 'tp') {
            if (argIndex < 0 || argIndex > 2) return [];
            const axis = ['X', 'Y', 'Z'][argIndex];
            return [{ value: '~', detail: 'Relative ' + axis + ' coordinate (or type a number)' }];
        }
        if (commandKey === 'fly') {
            if (argIndex !== 0) return [];
            return [
                { value: 'on', detail: 'Enable flight' },
                { value: 'off', detail: 'Disable flight' }
            ];
        }
        if (commandKey === 'noclip') {
            if (argIndex !== 0) return [];
            return [
                { value: 'on', detail: 'Enable NoClip (requires Dev Mode)' },
                { value: 'off', detail: 'Disable NoClip' }
            ];
        }
        if (commandKey === 'chunks') {
            if (argIndex !== 0) return [];
            return [
                { value: 'on', detail: 'Show chunk visualiser (requires Dev Mode)' },
                { value: 'off', detail: 'Hide chunk visualiser' }
            ];
        }
        if (commandKey === 'lods') {
            if (argIndex !== 0) return [];
            return [
                { value: 'on', detail: 'Show LOD visualiser (requires Dev Mode)' },
                { value: 'off', detail: 'Hide LOD visualiser' }
            ];
        }
        return [];
    }

    function getCommandSuggestions(value) {
        const parsed = parseCommandSuggestionInput(value);
        if (!parsed) return null;
        const query = parsed.currentText.toLowerCase();
        let candidates = [];
        if (parsed.tokenIndex === 0) {
            candidates = COMMAND_SUGGESTION_ENTRIES.concat(
                query ? COMMAND_ALIAS_SUGGESTION_ENTRIES : []
            );
        } else if (parsed.tokens.length > 0) {
            const entered = parsed.tokens[0].text.toLowerCase();
            const hasCommand = Object.prototype.hasOwnProperty.call(COMMANDS, entered);
            const commandKey = ALIASES[entered] || (hasCommand ? entered : null);
            if (!commandKey) return { parsed: parsed, options: [] };
            candidates = getCommandArgumentSuggestions(commandKey, parsed.tokenIndex - 1, query.length > 0);
        }
        const options = [];
        for (let i = 0; i < candidates.length; i++) {
            const candidate = candidates[i];
            if (String(candidate.value).toLowerCase().startsWith(query)) {
                options.push(candidate);
            }
        }
        return { parsed: parsed, options: options };
    }

    function clearCommandSuggestions() {
        commandSuggestionOptions = [];
        commandSuggestionContext = null;
        commandSuggestionIndex = 0;
        if (chatSuggestions) chatSuggestions.replaceChildren();
        if (chatInput) chatInput.setAttribute('aria-expanded', 'false');
    }

    function renderCommandSuggestions(parsed, options) {
        if (!chatSuggestions) return;
        commandSuggestionOptions = options;
        commandSuggestionContext = parsed;
        commandSuggestionIndex = 0;
        const fragment = document.createDocumentFragment();
        const query = parsed.currentText || '';
        const queryLower = query.toLowerCase();
        for (let i = 0; i < options.length; i++) {
            const option = options[i];
            const button = document.createElement('button');
            button.type = 'button';
            button.tabIndex = -1;
            button.className = 'chat-command-suggestion' + (i === 0 ? ' is-selected' : '');
            button.setAttribute('role', 'option');
            button.setAttribute('aria-selected', i === 0 ? 'true' : 'false');

            const valueElement = document.createElement('span');
            valueElement.className = 'chat-command-suggestion-value';
            const text = String(option.value);
            const matchLength = queryLower && text.toLowerCase().startsWith(queryLower) ? query.length : 0;
            if (matchLength > 0) {
                const matchSpan = document.createElement('span');
                matchSpan.className = 'chat-command-suggestion-match';
                matchSpan.textContent = text.slice(0, matchLength);
                valueElement.appendChild(matchSpan);
                if (matchLength < text.length) {
                    const restSpan = document.createElement('span');
                    restSpan.className = 'chat-command-suggestion-rest';
                    restSpan.textContent = text.slice(matchLength);
                    valueElement.appendChild(restSpan);
                }
            } else {
                valueElement.textContent = text;
            }
            button.appendChild(valueElement);

            if (option.detail) {
                const detailElement = document.createElement('span');
                detailElement.className = 'chat-command-suggestion-detail';
                detailElement.textContent = option.detail;
                button.appendChild(detailElement);
            }

            button.addEventListener('mousedown', function (event) { event.preventDefault(); });
            button.addEventListener('click', function (event) {
                event.preventDefault();
                event.stopPropagation();
                applyCommandSuggestion(option);
            });
            fragment.appendChild(button);
        }
        chatSuggestions.replaceChildren(fragment);
        chatInput.setAttribute('aria-expanded', 'true');
    }

    function setCommandInputMode(active) {
        if (chatContainer) chatContainer.classList.toggle('is-command-mode', !!active && chatOpen);
    }

    function updateCommandSuggestions() {
        if (!chatOpen || !chatInput || !chatSuggestions) {
            clearCommandSuggestions();
            setCommandInputMode(false);
            return;
        }
        const value = chatInput.value;
        const isCommandInput = typeof value === 'string' && value.charAt(0) === '/';
        setCommandInputMode(isCommandInput);
        if (suppressCommandSuggestions) {
            clearCommandSuggestions();
            return;
        }
        const result = getCommandSuggestions(value);
        if (!result || !result.options.length) {
            clearCommandSuggestions();
            return;
        }
        renderCommandSuggestions(result.parsed, result.options);
    }

    function setCommandSuggestionIndex(index) {
        if (!commandSuggestionOptions.length || !chatSuggestions) return;
        const count = commandSuggestionOptions.length;
        const next = ((index % count) + count) % count;
        commandSuggestionIndex = next;
        const buttons = chatSuggestions.children;
        for (let i = 0; i < buttons.length; i++) {
            const selected = i === next;
            buttons[i].classList.toggle('is-selected', selected);
            buttons[i].setAttribute('aria-selected', selected ? 'true' : 'false');
        }
        const selectedButton = buttons[next];
        if (selectedButton && selectedButton.scrollIntoView) {
            selectedButton.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
    }

    function applyCommandSuggestion(option) {
        if (!chatInput || !commandSuggestionContext || !option) return false;
        const context = commandSuggestionContext;
        const replacement = String(option.value) + ' ';
        const value = chatInput.value;
        chatInput.value = value.slice(0, context.currentStart) + replacement + value.slice(context.currentEnd);
        setCaretToEnd();
        suppressCommandSuggestions = false;
        updateCommandSuggestions();
        return true;
    }

    function completeCommand() {
        if (!commandSuggestionOptions.length) return false;
        const index = Math.max(0, Math.min(commandSuggestionIndex, commandSuggestionOptions.length - 1));
        return applyCommandSuggestion(commandSuggestionOptions[index]);
    }

    function onChatInputChanged() {
        suppressCommandSuggestions = false;
        updateCommandSuggestions();
    }

    function openChat(prefill) {
        if (chatOpen || !chatContainer || !chatInput) return false;
        chatOpen = true;
        window.isChatOpen = true;
        if (document.body) document.body.classList.add('chat-open');
        clearMovementInput();

        if (idleTimer) {
            clearTimeout(idleTimer);
            idleTimer = null;
        }
        chatContainer.classList.add('is-open');
        chatContainer.classList.remove('is-idle');
        chatInput.value = prefill || '';
        historyIndex = -1;
        draftBeforeHistory = '';
        suppressCommandSuggestions = false;

        // Release pointer lock so typing is comfortable. Input_System ignores
        // this lock loss while chat is open instead of pausing the game.
        let releasedPointerLock = false;
        if (window.isPointerLocked && window.exitGamePointerLock) {
            releasedPointerLock = true;
            window.__chatReleasedPointerLockAt = performance.now();
            window.exitGamePointerLock();
        }
        const focusInput = function () {
            if (!chatOpen || !chatInput) return;
            chatInput.focus({ preventScroll: true });
            setCaretToEnd();
        };
        focusInput();
        if (releasedPointerLock) {
            // Pointer lock can finish releasing just after focus() is called.
            requestAnimationFrame(focusInput);
            setTimeout(focusInput, 60);
        }
        scrollLogToBottom();
        updateLogFade();
        updateCommandSuggestions();
        return true;
    }

    function closeChat(options) {
        options = options || {};
        if (!chatOpen) {
            if (document.body) document.body.classList.remove('chat-open');
            if (chatContainer) chatContainer.classList.remove('is-open');
            suppressCommandSuggestions = false;
            clearCommandSuggestions();
            setCommandInputMode(false);
            return;
        }
        chatOpen = false;
        window.isChatOpen = false;
        if (document.body) document.body.classList.remove('chat-open');
        if (chatContainer) chatContainer.classList.remove('is-open');
        if (chatInput) {
            chatInput.value = '';
            chatInput.blur();
        }
        suppressCommandSuggestions = false;
        clearCommandSuggestions();
        setCommandInputMode(false);
        historyIndex = -1;
        draftBeforeHistory = '';
        scheduleIdle();
        updateLogFade();

        if (options.requestPointerLock !== false &&
            window.isPlayerControlEnabled &&
            window.isLandscape &&
            !window.isMobileDevice()) {
            if (window.requestGamePointerLock) window.requestGamePointerLock();
        }
    }

    function submitChatInput() {
        const text = chatInput.value.trim();
        if (!text) {
            closeChat();
            return;
        }
        rememberHistory(text);
        const isCommand = text.startsWith('/');
        // Close chat first so command mode (hidden log) is cleared before any
        // output is appended. Otherwise output can be laid out while the log is
        // still hidden and any error thrown by a command leaves chat stuck open.
        closeChat();
        if (isCommand) {
            // Commands only show their output, never the entered command itself.
            try {
                executeCommand(text);
            } catch (error) {
                console.error('Command execution failed:', error);
                const detail = error && error.message ? error.message : String(error);
                addSystemMessage('Command failed: ' + detail, 'error');
            }
        } else {
            addPlayerMessage(text);
        }
    }

    function onChatInputKeyDown(event) {
        if (!chatOpen) return;
        if (event.isComposing || event.keyCode === 229) return;

        if (event.code === 'Enter' || event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            if (event.repeat) return;
            submitChatInput();
            return;
        }
        if (event.code === 'Escape' || event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            closeChat();
            return;
        }
        if (event.code === 'ArrowUp' || event.key === 'ArrowUp') {
            if (commandSuggestionOptions.length) {
                event.preventDefault();
                event.stopPropagation();
                setCommandSuggestionIndex(commandSuggestionIndex - 1);
                return;
            }
            if (browseHistory(-1)) {
                event.preventDefault();
                event.stopPropagation();
            }
            return;
        }
        if (event.code === 'ArrowDown' || event.key === 'ArrowDown') {
            if (commandSuggestionOptions.length) {
                event.preventDefault();
                event.stopPropagation();
                setCommandSuggestionIndex(commandSuggestionIndex + 1);
                return;
            }
            if (browseHistory(1)) {
                event.preventDefault();
                event.stopPropagation();
            }
            return;
        }
        if (event.code === 'Tab' || event.key === 'Tab') {
            event.preventDefault();
            event.stopPropagation();
            completeCommand();
        }
    }

    function onChatInputBlur() {
        if (!chatOpen) return;
        setTimeout(function () {
            if (!chatOpen || !chatInput) return;
            const active = document.activeElement;
            if (active && active !== chatInput) {
                if (isEditableTarget(active)) return;
                if (active.closest && active.closest('#intro-tuner')) return;
            }
            chatInput.focus({ preventScroll: true });
        }, 0);
    }

    function onGlobalChatKeyDown(event) {
        if (chatOpen) {
            if (event.code === 'Escape' || event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                if (event.stopImmediatePropagation) event.stopImmediatePropagation();
                closeChat();
                return;
            }
            if (event.code === 'F2' || event.key === 'F2') {
                closeChat({ requestPointerLock: false });
                return;
            }
            return;
        }

        if (event.repeat) return;
        if (event.ctrlKey || event.altKey || event.metaKey) return;
        const target = event.target;
        if (isEditableTarget(target)) return;
        if (target && target.closest && target.closest('#intro-tuner')) return;
        const tuner = document.getElementById('intro-tuner');
        if (tuner && !tuner.classList.contains('is-hidden')) return;
        if (!canOpenChat()) return;

        if (event.code === 'KeyT' || event.key === 't' || event.key === 'T') {
            event.preventDefault();
            event.stopPropagation();
            openChat('');
            return;
        }
        if (event.code === 'Backquote' || event.key === '`' || event.key === '~') {
            event.preventDefault();
            event.stopPropagation();
            openChat('/');
        }
    }

    function initChat() {
        if (initialized) return;
        initialized = true;
        chatContainer = document.getElementById('chat-container');
        chatLog = document.getElementById('chat-log');
        chatInput = document.getElementById('chat-input');
        chatSuggestions = document.getElementById('chat-command-suggestions');
        if (!chatContainer || !chatLog || !chatInput) return;

        chatInput.addEventListener('keydown', onChatInputKeyDown);
        chatInput.addEventListener('input', onChatInputChanged);
        chatInput.addEventListener('blur', onChatInputBlur);
        chatLog.addEventListener('click', onChatLogClick);
        chatLog.addEventListener('scroll', updateLogFade, { passive: true });
        window.addEventListener('resize', updateLogFade);
        window.addEventListener('keydown', onGlobalChatKeyDown, true);

        // If gameplay control ends while chat is open (pause, title menu, UI hidden),
        // close chat so it can never be left open/hidden and freeze movement later.
        if (document.body && window.MutationObserver) {
            new MutationObserver(function () {
                if (chatOpen && !canOpenChat()) {
                    closeChat({ requestPointerLock: false });
                }
            }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initChat, { once: true });
    } else {
        initChat();
    }
})();
