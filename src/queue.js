/* TankTrouble Queue: in an online game, one of the boxes on the right with how many are playing, the queue in the
 * game's own order (1st, 2nd...) and who's spectating, plus [1st] / [Spec] tags after names in the game's chat.
 * The queue box from TankTrouble Color Lab, on its own.
 * It reads the game state the server sends (message type 26) by listening on the game's connection, alongside the game's
 * own handler (nothing is changed or sent), and knows you're in a game from the game's Phaser state ('Game').
 * Names come from TankTrouble's own player details, one lookup at a time. Runs in the page's main world at document_start. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else api.install(root);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const OUT = 'color:#fff;text-shadow:-1px -1px 0 #000,1px -1px 0 #000,-1px 1px 0 #000,1px 1px 0 #000,0 0 2px #000';
  const BLUE = 'rgb(66,93,106)';

  /** The game's own wording: 1st, 2nd, 3rd, 4th... 11th, 12th, 13th. */
  function readOrdinal(n) {
    const tens = n % 100;
    const ones = n % 10;
    if (tens >= 11 && tens <= 13) return n + 'th';
    return n + (ones === 1 ? 'st' : ones === 2 ? 'nd' : ones === 3 ? 'rd' : 'th');
  }

  /** Who's playing, the queue in the order they joined it, and who's spectating, from a game state (message type 26). */
  function readLists(state) {
    const players = state && Array.isArray(state.playerStates) ? state.playerStates : [];
    return {
      playing: players.filter(player => !player.queued),
      queued: players.filter(player => player.queued).sort((first, second) => first.enqueueTime - second.enqueueTime),
      watching: state && Array.isArray(state.spectatorIds) ? state.spectatorIds.map(String) : [],
      max: (state && state.maxActivePlayerCount) || 0
    };
  }

  const escape = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

  function install(root) {
    const T = (root.TankTroubleQueue = root.TankTroubleQueue || {});
    if (T.installed) return;
    T.installed = true;
    let gameState = null; // the latest game state the server sent
    let states = null; // the main game's Phaser state manager, once it has started 'Game'
    let cogOpen = false;
    let drawSoon = false;
    let chatBody = null;
    const names = {}; // player ID -> name, '' while being looked up
    const lookups = [];
    let looking = false;
    let settings = {};
    try { settings = JSON.parse(localStorage.getItem('ttQueue') || '{}') || {}; } catch {}
    delete settings.pos; // (the box used to float and be moved, resized and locked: it sits in the column now)
    delete settings.scale;
    delete settings.unlocked;
    const save = () => { try { localStorage.setItem('ttQueue', JSON.stringify(settings)); } catch {} };

    // The game's connection: a listener of our own next to the game's handler, so its messages are only read.
    const desc = Object.getOwnPropertyDescriptor(root.WebSocket.prototype, 'onmessage');
    if (desc && desc.set) {
      Object.defineProperty(root.WebSocket.prototype, 'onmessage', {
        configurable: true,
        enumerable: desc.enumerable,
        get() { return desc.get.call(this); },
        set(handler) {
          if (!this.ttQueueListening) {
            this.ttQueueListening = true;
            this.addEventListener('message', event => {
              if (typeof event.data !== 'string' || !event.data.startsWith('{"_typeId":26')) return;
              try {
                const state = JSON.parse(event.data).gameState;
                gameState = state && Array.isArray(state.playerStates) ? state : null;
              } catch {}
              if (!drawSoon) {
                drawSoon = true;
                requestAnimationFrame(() => {
                  drawSoon = false;
                  tick();
                });
              } // (shown the frame the game state arrives; a burst of states draws once)
            });
          }
          desc.set.call(this, handler);
        }
      });
    }

    // In a game: the game's Phaser state manager has started 'Game' and is still on it.
    const hookPhaser = setInterval(() => {
      const manager = root.Phaser && root.Phaser.StateManager;
      if (!manager) return;
      clearInterval(hookPhaser);
      const start = manager.prototype.start;
      manager.prototype.start = function (key, ...rest) {
        if (key === 'Game') states = this;
        return start.call(this, key, ...rest);
      };
    }, 50);

    /** The tanks logged in on this page (yours), from the game's own lists. */
    function readMine() {
      const mine = new Set();
      for (const list of [root.g_users, root.g_guests]) {
        if (list && typeof list === 'object') for (const id of Object.keys(list)) mine.add(String(id));
      }
      return mine;
    }

    function readName(pid) {
      if (names[pid] === undefined) {
        names[pid] = '';
        lookups.push(pid);
        lookUp();
      }
      return names[pid];
    }
    /** One lookup at a time, about one a second, from TankTrouble itself. */
    function lookUp() {
      if (looking || !lookups.length) return;
      looking = true;
      const pid = lookups.shift();
      fetch('/ajax/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ jsonrpc: '2.0', method: 'tanktrouble.getPlayerDetails', id: 1, params: [pid] })
      })
        .then(response => response.json())
        .then(reply => {
          const data = reply && reply.result && reply.result.data;
          if (data && data.username) names[pid] = String(data.username);
          else delete names[pid]; // asked again next time it's shown
        })
        .catch(() => { delete names[pid]; })
        .finally(() => {
          looking = false;
          setTimeout(lookUp, 700);
        });
    }

    function tick() {
      if (!(states && states.current === 'Game')) gameState = null; // left the game: the next game sends its own
      populate();
      const body = document.querySelector('#chat .body');
      if (body && body !== chatBody) {
        chatWatch.disconnect();
        chatWatch.observe(body, { childList: true });
        chatBody = body;
      } // (only new lines are looked at, never the whole chat)
    }

    function populate() {
      const column = document.getElementById('tertiaryContent');
      let box = document.getElementById('ttQueueBox');
      // Color Lab has its own queue box: only one shows
      if (!gameState || !column || document.getElementById('ttclQueue')) {
        if (box) box.remove();
        return;
      }
      if (!box) {
        box = document.createElement('div');
        box.id = 'ttQueueBox';
        box.className = 'snippet';
        box.style.cssText = 'text-align:left;padding:4px 5px 5px;box-sizing:border-box;font:12px Arial';
        const section = (k, label) => `<div data-k="${k}" style="margin-top:4px;border-top:1px solid rgba(103,146,166,.35);padding-top:3px">` +
          `<div style="font:12px TankTrouble,Arial;color:${BLUE};margin-bottom:1px">${label}</div><div></div></div>`;
        box.innerHTML = '<div data-k="head"></div><div data-k="opts"></div>' +
          '<div data-k="list" style="overflow-y:auto;scrollbar-width:thin;scrollbar-color:rgba(103,146,166,.6) transparent">' +
          section('queued', 'In queue') + section('watching', 'Spectating') + '</div>' +
          '<style>#ttQueueBox span[data-pid]:hover{text-decoration:underline;filter:brightness(1.2)}' +
          '#ttQueueBox tank-icon canvas{height:22px;width:auto;vertical-align:middle;pointer-events:auto;cursor:pointer}</style>';
        box.ttQueueRows = new Map();
        box.addEventListener('mouseover', event => {
          const name = event.target.closest('[data-pid]');
          if (name) readProfileIcon(name.dataset.pid);
        });
        // the profile cards are made ready when the pointer comes to the box, never in the background during a round
        box.addEventListener('mouseenter', () => {
          if (!gameState) return;
          const lists = readLists(gameState);
          warmList([...lists.queued.map(player => String(player.playerId)), ...lists.watching]);
        });
        box.addEventListener('click', event => {
          if (event.target.closest('[data-k=cog]')) {
            cogOpen = !cogOpen;
            populate();
            return;
          }
          const option = event.target.closest('[data-opt]');
          if (option) {
            settings[option.dataset.opt] = !settings[option.dataset.opt];
            save();
            populate();
            return;
          }
          if (event.target.closest('[data-k=tog]')) {
            settings.shut = !settings.shut;
            save();
            populate();
            return;
          }
          const name = event.target.closest('[data-pid]');
          if (name) openProfile(name);
        });
      }
      // one of the game's boxes in the right-hand column, straight under Message The Laboratory
      const above = document.getElementById('messagesSnippet');
      if (box.parentNode !== column || (above && box.previousSibling !== above)) {
        column.insertBefore(box, above ? above.nextSibling : null);
      }
      const lists = readLists(gameState);
      const shut = settings.shut === true;
      const pictures = settings.noPictures !== true;
      const head = '<div data-k="tog" title="Show or hide the players" style="position:relative;cursor:pointer;user-select:none;text-align:center;padding:1px 14px 0">' +
        `<span style="font:14px TankTrouble,Arial;color:${BLUE}">Queue <span style="display:inline-block;width:0;height:0;border-top:4px solid transparent;border-bottom:4px solid transparent;border-left:6px solid currentColor;margin-left:2px;vertical-align:1px;transform:rotate(${shut ? 0 : 90}deg)"></span></span>` +
        `<span data-k="cog" title="Queue box settings" style="position:absolute;right:-2px;top:0;padding:0 2px;font:13px Arial;cursor:pointer;opacity:${cogOpen ? 1 : 0.55}">⚙</span>` +
        `<div style="font:bold 10px Arial;color:${BLUE}">${lists.playing.length}/${lists.max || lists.playing.length} playing · ${lists.queued.length} waiting · ${lists.watching.length} watching</div></div>`;
      if (box.ttQueueHead !== head) {
        box.ttQueueHead = head;
        box.querySelector('[data-k=head]').innerHTML = head;
      }
      let opts = '';
      if (cogOpen) {
        const option = (key, label, on) => `<div data-opt="${key}" style="display:flex;justify-content:space-between;padding:2px 0;cursor:pointer;font:11px Arial">${label}<b>${on ? 'On' : 'Off'}</b></div>`;
        opts = '<div style="margin-top:4px;border-top:1px solid rgba(103,146,166,.35);padding-top:2px">' +
          option('noPictures', 'Tank pictures', pictures) + option('noTags', 'Tags in chat', settings.noTags !== true) + '</div>';
      } // (click a line to change it)
      if (box.ttQueueOpts !== opts) {
        box.ttQueueOpts = opts;
        box.querySelector('[data-k=opts]').innerHTML = opts;
      }
      const list = box.querySelector('[data-k=list]');
      list.style.display = shut ? 'none' : '';
      if (shut) return;
      const mine = readMine();
      populateRows(box, 'queued', lists.queued.map((player, i) => [String(player.playerId), readOrdinal(i + 1)]), mine, pictures);
      populateRows(box, 'watching', lists.watching.map(pid => [pid, '']), mine, pictures);
      const listed = new Set([...lists.queued.map(player => String(player.playerId)), ...lists.watching]);
      for (const [id, row] of box.ttQueueRows) {
        if (!listed.has(id)) {
          row.remove();
          box.ttQueueRows.delete(id);
        }
      } // (someone who left the game)
      const fit = innerHeight - (list.getBoundingClientRect().top + scrollY) - 12;
      list.style.maxHeight = `${Math.max(120, Math.min(fit, (pictures ? 26 : 18) * 14))}px`; // (down to the bottom of the window, about a dozen players at most, then it scrolls)
    }

    // One list's rows, kept from one update to the next: a row only changes the part that changed and keeps its tank
    // picture, so each picture is drawn once (rebuilding the list redrew every tank in one frame, a stutter mid-round)
    function populateRows(box, k, rows, mine, pictures) {
      const section = box.querySelector(`[data-k=${k}]`);
      const holder = section.lastChild;
      section.style.display = rows.length ? '' : 'none';
      let at = holder.firstChild;
      for (const [id, tag] of rows) {
        let row = box.ttQueueRows.get(id);
        if (row && row.ttQueuePictures !== pictures) {
          if (row === at) at = at.nextSibling;
          row.remove();
          row = null;
        } // (tank pictures turned on or off)
        if (!row) {
          row = document.createElement('div');
          row.style.cssText = 'display:flex;align-items:center;gap:3px;padding:1px 0';
          row.innerHTML = `<span style="display:none;flex:none;min-width:22px;font:bold 10px Arial;color:${BLUE}"></span>` +
            (pictures ? `<tank-icon data-pid="${escape(id)}" data-player-id="${escape(id)}"></tank-icon>` : '') +
            `<span data-pid="${escape(id)}" style="cursor:pointer;min-width:0;flex:0 1 auto;font:12px TankTrouble,Arial;line-height:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${OUT}"></span>` +
            '<span style="flex:none;font:bold 9px Arial;color:#2f7fd6"></span>';
          row.ttQueuePictures = pictures;
          box.ttQueueRows.set(id, row);
        }
        const tagEl = row.firstChild;
        const nameEl = row.querySelector('span[data-pid]');
        const name = readName(id) || `Player ${id}`;
        if (tagEl.textContent !== tag) {
          tagEl.textContent = tag;
          tagEl.style.display = tag ? '' : 'none';
        }
        if (nameEl.textContent !== name) {
          nameEl.textContent = name;
          nameEl.title = `${name}: click to see their tank`;
        }
        const you = mine.has(id) ? 'YOU' : '';
        if (row.lastChild.textContent !== you) row.lastChild.textContent = you;
        if (row === at) at = at.nextSibling;
        else holder.insertBefore(row, at); // (a tank picture moved in the page is not drawn again)
      }
    }

    // [1st] (place in the queue) or [Spec] (spectating) after each name in a new chat line, as the player is then
    const chatWatch = new MutationObserver(changes => {
      for (const change of changes) {
        for (const node of change.addedNodes) {
          if (node.classList && node.classList.contains('chatMessage')) tagChatLine(node);
        }
      }
    });
    function tagChatLine(line) {
      if (!gameState || settings.noTags === true) return;
      const lists = readLists(gameState);
      for (const name of line.querySelectorAll('.username[data-player-id]')) {
        const id = name.getAttribute('data-player-id');
        const place = lists.queued.findIndex(player => String(player.playerId) === id);
        let tag = '';
        let colour = 'rgb(192,122,0)';
        if (place >= 0) tag = `[${readOrdinal(place + 1)}]`;
        else if (lists.watching.includes(id)) {
          tag = '[Spec]';
          colour = 'rgb(106,90,205)';
        }
        if (tag) {
          const mark = document.createElement('span');
          mark.textContent = tag;
          mark.style.cssText = `font:bold 12px Arial;margin:0 3px;color:${colour};text-shadow:0 0 3px #fff,0 0 3px #fff`;
          name.after(mark);
        }
      }
    }

    // A player's profile card, the game's own: opened through an invisible clickable tank picture of theirs at the name.
    // The picture is made when the pointer comes over the name (and for everyone listed once the pointer comes to the box),
    // so the card opens smoothly; the last 12 are kept.
    const profileIcons = new Map();
    function readProfileIcon(id) {
      let icon = profileIcons.get(id);
      if (icon) return icon;
      if (profileIcons.size >= 12) {
        const [oldest, old] = profileIcons.entries().next().value;
        old.remove();
        profileIcons.delete(oldest);
      }
      icon = document.createElement('tank-icon');
      icon.setAttribute('interactive', '');
      icon.setAttribute('size', 'large');
      icon.setAttribute('data-player-id', id);
      icon.style.cssText = 'position:fixed;left:0;top:0;opacity:0;pointer-events:none';
      document.body.appendChild(icon);
      const picture = icon.querySelector('canvas');
      if (picture) picture.style.cssText = 'display:block;width:1px;height:1px'; // (the card opens beside the picture)
      profileIcons.set(id, icon);
      return icon;
    }
    let warmQueue = [];
    let warming = false;
    function warmList(ids) {
      warmQueue = ids.filter(id => !profileIcons.has(id)).slice(0, 12);
      if (warmQueue.length && !warming) {
        warming = true;
        warmNext();
      }
    }
    function warmNext() {
      const id = warmQueue.shift();
      if (id === undefined) {
        warming = false;
        return;
      }
      readProfileIcon(id);
      setTimeout(() => requestIdleCallback(warmNext, { timeout: 2000 }), 400);
    }
    // a click while that card is already open, or straight after the last one, is ignored (opening it again redraws it)
    let lastProfile = { id: '', at: 0 };
    function openProfile(name) {
      const id = name.dataset.pid;
      const card = document.getElementById('tankinfo');
      if (Date.now() - lastProfile.at < 400 || (lastProfile.id === id && card && card.offsetParent !== null)) return;
      lastProfile = { id, at: Date.now() };
      const at = name.getBoundingClientRect();
      const icon = readProfileIcon(id);
      icon.style.left = `${Math.round(at.right)}px`;
      icon.style.top = `${Math.round(Math.max(at.top - 10, 190))}px`; // (below the game's top bar)
      const picture = icon.querySelector('canvas');
      if (picture) {
        picture.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        keepCardOnScreen(40);
      }
    }
    // the game places its card beside the picture, which can leave it past the window's edge: pulled back inside
    function keepCardOnScreen(frames) {
      const card = document.getElementById('tankinfo');
      if (card && card.offsetParent !== null) {
        const page = document.documentElement;
        const left = parseFloat(card.style.left);
        const top = parseFloat(card.style.top);
        if (!isNaN(left) && !isNaN(top)) {
          const inLeft = Math.max(scrollX + 8, Math.min(scrollX + page.clientWidth - card.offsetWidth - 8, left));
          const inTop = Math.max(scrollY + 8, Math.min(scrollY + page.clientHeight - card.offsetHeight - 8, top));
          if (inLeft !== left || inTop !== top) {
            card.style.left = `${inLeft}px`;
            card.style.top = `${inTop}px`;
          }
        }
      }
      if (frames > 1) requestAnimationFrame(() => keepCardOnScreen(frames - 1));
    }

    setInterval(() => { try { tick(); } catch {} }, 1000);
  }

  return { install, readOrdinal, readLists };
});
