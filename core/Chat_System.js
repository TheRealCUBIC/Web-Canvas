/* Chat_System.js
   Minecraft-style chat and slash-command console.
   T opens chat, the backquote (~) key opens it prefilled with "/", Enter sends,
   Escape closes, and Up/Down browse sent history.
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
    let idleTimer = null;
    let fadePreview = false;
    let messageHistory = [];
    let historyIndex = -1;
    let draftBeforeHistory = '';

    // Kept in sync with the temporary tuner slider; 0.62 reproduces the
    // original 0.38 top opacity across 2 rows.
    const DEFAULT_CHAT_FADE_STRENGTH = 0.62;
    const BASE_FADE_SPAN_ROWS = 2;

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
        if (window.keysPressed) {
            Object.keys(window.keysPressed).forEach(function (key) {
                window.keysPressed[key] = false;
            });
        }
        if (window.player && window.player.velocity && window.player.velocity.set) {
            window.player.velocity.set(0, 0, 0);
        }
    }

    function scheduleIdle() {
        if (!chatContainer) return;
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(function () {
            idleTimer = null;
            if (!chatOpen && !fadePreview) chatContainer.classList.add('is-idle');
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

    // The top end of a full, scrollable log fades out by the tuner-controlled
    // strength; everything below the fade span stays fully opaque.
    function getChatFadeStrength() {
        const raw = window.gameSettings ? Number(window.gameSettings.chatFade) : NaN;
        if (!Number.isFinite(raw)) return DEFAULT_CHAT_FADE_STRENGTH;
        return Math.max(0, Math.min(1, raw));
    }

    function updateLogFade() {
        if (!chatLog) return;
        const rows = chatLog.children;
        if (!rows.length) return;
        const strength = getChatFadeStrength();
        const overflowing = chatLog.scrollHeight > chatLog.clientHeight + 1;
        if (!overflowing || strength <= 0.001) {
            for (let i = 0; i < rows.length; i++) rows[i].style.opacity = '';
            return;
        }
        const minOpacity = 1 - strength;
        const spanRows = (strength / DEFAULT_CHAT_FADE_STRENGTH) * BASE_FADE_SPAN_ROWS;
        const logTop = chatLog.getBoundingClientRect().top;
        const rowHeight = rows[0].getBoundingClientRect().height || 30;
        const fadeSpan = Math.max(rowHeight * spanRows, 1);
        for (let i = 0; i < rows.length; i++) {
            const rect = rows[i].getBoundingClientRect();
            const center = rect.top + rect.height / 2 - logTop;
            const t = Math.min(1, Math.max(0, center / fadeSpan));
            const opacity = minOpacity + (1 - minOpacity) * t;
            rows[i].style.opacity = opacity.toFixed(3);
        }
    }

    // Live preview hook for the temporary tuner slider.
    window.refreshChatFade = function () {
        updateLogFade();
    };

    // While the tuner panel is open, keep the existing chat history visible so
    // the slider can be previewed.
    window.setChatFadePreview = function (active) {
        fadePreview = !!active;
        if (!chatContainer) return;
        if (fadePreview) {
            if (idleTimer) {
                clearTimeout(idleTimer);
                idleTimer = null;
            }
            if (chatLog && chatLog.children.length) {
                chatContainer.classList.remove('is-idle');
            }
            updateLogFade();
        } else if (!chatOpen) {
            touchActivity();
        }
    };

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
        content.textContent = text;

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
        content.textContent = text;

        row.appendChild(content);
        appendRow(row);
    }

    // --- Commands -----------------------------------------------------------

    const HELP_OVERVIEW = [
        '/help [command] - Show this help',
        '/tp <x> <y> <z> - Teleport (use ~ for relative, e.g. /tp ~ ~5 ~)',
        '/spawn - Teleport back to spawn',
        '/where - Show your coordinates',
        '/fly [on|off] - Toggle flight',
        '/noclip [on|off] - Toggle NoClip (Dev Mode only)',
        '/clear - Clear chat'
    ];

    const HELP_DETAILS = {
        help: 'Usage: /help [command] - Show the command list or details for one command.',
        tp: 'Usage: /tp <x> <y> <z> - Teleport to coordinates. Use ~ for relative values, e.g. /tp ~ ~5 ~. Alias: /teleport.',
        clear: 'Usage: /clear - Clear all chat messages.',
        where: 'Usage: /where - Show your current coordinates and facing. Alias: /pos.',
        spawn: 'Usage: /spawn - Teleport back to the spawn point (0, 5, 0).',
        fly: 'Usage: /fly [on|off] - Toggle flight, or turn it on/off.',
        noclip: 'Usage: /noclip [on|off] - Toggle NoClip (requires Dev Mode, F3).'
    };

    const ALIASES = {
        teleport: 'tp',
        pos: 'where',
        coords: 'where',
        '?': 'help'
    };

    const SUGGESTION_CANDIDATES = [
        'help', 'tp', 'teleport', 'clear', 'where', 'pos', 'spawn', 'fly', 'noclip'
    ];

    const COMPLETION_NAMES = [
        'help', 'tp', 'teleport', 'clear', 'where', 'pos', 'spawn', 'fly', 'noclip'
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
        return true;
    }

    function completeCommand() {
        const value = chatInput.value;
        if (!value.startsWith('/') || /\s/.test(value)) return false;
        const typed = value.slice(1).toLowerCase();
        if (!typed) return false;
        const matches = COMPLETION_NAMES.filter(function (name) {
            return name.startsWith(typed);
        });
        if (!matches.length) return false;
        if (matches.length === 1) {
            chatInput.value = '/' + matches[0] + ' ';
            setCaretToEnd();
            return true;
        }
        let common = matches[0];
        for (let i = 1; i < matches.length; i++) {
            while (!matches[i].startsWith(common)) {
                common = common.slice(0, -1);
            }
        }
        if (common.length > typed.length) {
            chatInput.value = '/' + common;
            setCaretToEnd();
            return true;
        }
        addSystemMessage('Matches: /' + matches.join(', /'), 'info');
        return true;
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
        return true;
    }

    function closeChat(options) {
        options = options || {};
        if (!chatOpen) return;
        chatOpen = false;
        window.isChatOpen = false;
        if (document.body) document.body.classList.remove('chat-open');
        if (chatContainer) chatContainer.classList.remove('is-open');
        if (chatInput) {
            chatInput.value = '';
            chatInput.blur();
        }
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
        if (text.startsWith('/')) {
            addPlayerMessage(text);
            executeCommand(text);
        } else {
            addPlayerMessage(text);
        }
        closeChat();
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
            if (browseHistory(-1)) {
                event.preventDefault();
                event.stopPropagation();
            }
            return;
        }
        if (event.code === 'ArrowDown' || event.key === 'ArrowDown') {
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
        if (!chatContainer || !chatLog || !chatInput) return;

        chatInput.addEventListener('keydown', onChatInputKeyDown);
        chatInput.addEventListener('blur', onChatInputBlur);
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
