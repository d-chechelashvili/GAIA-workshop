/* Follow-up deck widgets.
   hilo: one round of the decision-model demo (rounds.js). Left, what goes in: the facts as people read them, and what
   the model is sent (question, answers, facts). Right, what comes out: the model's answer, as bars and as numbers.
   Steps: 1 asks the model about state a; 2 shows the twist (state b); 3 asks about it. Stepping back clears the
   answer and stepping forward asks again, so a round can be replayed. Answers come live from a /__decide proxy on the
   server that serves the deck (it adds the key); with no proxy, or when it fails, they come from the recorded answers
   (window.RECORDED), marked "recorded". */
(function () {
  const W = window.Widgets, U = window.U;
  const R = window.ROUNDS;

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // JSON with numbers rounded to 2 places, as HTML. Lines holding a `mark` string are highlighted (the twist).
  function jsonHtml(obj, mark) {
    const text = JSON.stringify(obj, (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? +v.toFixed(2) : v), 2);
    return text.split('\n').map((l) => {
      const h = esc(l)
        .replace(/^(\s*)(&quot;[^&]*?&quot;)(:)/, '$1<span class="jk">$2</span>$3')
        .replace(/(: |^\s*)(&quot;.*&quot;)(,?)$/, '$1<span class="js">$2</span>$3')
        .replace(/(: )(-?[\d.]+)(,?)$/, '$1<span class="jn">$2</span>$3');
      return mark && mark.some((m) => l.includes(m)) ? `<span class="jm">${h}</span>` : h;
    }).join('\n');
  }

  async function ask(round, which) {
    const t0 = performance.now();
    let out, live = true;
    try {
      // A short timeout: on a bad network the room should see the recorded answer in seconds, not watch "asking…".
      const r = await fetch('/__decide', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(R.request(round, which)), signal: AbortSignal.timeout(2500) });
      if (!r.ok) throw new Error(await r.text());
      out = await r.json();
    } catch (e) {
      console.warn('decision demo: live call failed, using the recorded answer.', e.message || e);
      out = (window.RECORDED || {})[`${round.id}:${which}`];
      live = false;
      if (!out) throw new Error('no live answer and nothing recorded');
    }
    // Let the "asking" state show for a beat, so the room sees the question go out.
    const wait = 450 - (performance.now() - t0);
    if (wait > 0 && !U.reduced) await new Promise((res) => setTimeout(res, wait));
    return { ...out, live };
  }

  W.hilo = (node) => {
    const round = R.rounds.find((r) => r.id === node.dataset.round);
    if (!round) { node.textContent = 'no round ' + node.dataset.round; return {}; }
    const qid = round.question.id, hasB = !!round.b;
    const last = {}; // which -> the latest answer, for the overview table
    let shown = -1, alive = true, ticket = 0;

    const stateView = U.el('div', { class: 'hl-state' });
    const sentView = U.el('pre', { class: 'hl-json' });
    const guessView = U.el('div', { class: 'hl-guess' });
    const barsView = U.el('div', { class: 'hl-bars' });
    const outView = U.el('pre', { class: 'hl-json hl-res' });
    const meta = U.el('div', { class: 'hl-meta' });
    node.innerHTML = '';
    node.append(U.el('div', { class: 'hl' },
      U.el('div', { class: 'hl-col' }, U.el('div', { class: 'hl-h' }, U.el('span', {}, 'What goes in')), stateView, sentView),
      U.el('div', { class: 'hl-col' }, U.el('div', { class: 'hl-h' }, U.el('span', {}, 'What comes out'), meta), guessView, barsView, outView)));

    function renderState(which) {
      const st = round[which], changed = which === 'b' ? round.changed : null;
      stateView.innerHTML = '';
      if (which === 'b' && round.twist) stateView.append(U.el('div', { class: 'hl-twist' }, 'Twist · ' + round.twist));
      if (Array.isArray(st)) {
        const url = st.find((p) => p.type === 'image_url').image_url.url, credit = (round.credits || {})[url.split('/').pop()];
        // The credit is drawn over the page, not the picture: the model is sent the picture alone.
        stateView.append(U.el('figure', { class: 'hl-img' + (changed ? ' hl-changed' : '') },
          U.el('img', { src: url, alt: 'The picture sent to the model' }), credit ? U.el('figcaption', {}, credit) : ''));
      } else {
        for (const [k, v] of Object.entries(st)) {
          stateView.append(U.el('div', { class: 'hl-kv' + (k === changed ? ' hl-changed' : '') },
            U.el('span', { class: 'k' }, k.replace(/_/g, ' ')), U.el('span', { class: 'v' }, v)));
        }
      }
      const mark = which === 'b' ? [Array.isArray(st) ? '"facts"' : `"${round.changed}"`] : null;
      sentView.innerHTML = jsonHtml(R.sent(round, which), mark);
      const hit = sentView.querySelector('.jm');
      sentView.scrollTop = hit ? Math.max(0, hit.offsetTop + hit.offsetHeight + 40 - sentView.clientHeight) : 0;
    }

    function renderOut(res, asking) {
      const answer = res ? res.response.answers[qid] : null;
      const ps = R.probabilities(round, answer), top = answer ? R.headline(round, answer) : null;
      guessView.innerHTML = '';
      guessView.className = 'hl-guess' + (top ? ' answered' : '');
      if (top) guessView.append(U.el('span', { class: 'q' }, `${top[0]}: ${Math.round(top[1] * 100)}%`), U.el('span', { class: 'who' }, 'the model'));
      else guessView.append(U.el('span', { class: 'q' }, round.guess), U.el('span', { class: 'who' }, 'your guess'));
      barsView.innerHTML = '';
      barsView.classList.toggle('asking', !!asking);
      for (const [label, p] of ps) {
        barsView.append(U.el('div', { class: 'hl-bar' + (top && label === top[0] ? ' top' : '') },
          U.el('span', { class: 'lbl' }, label),
          U.el('div', { class: 'track' }, U.el('i', { style: { width: p == null ? '0%' : Math.max(0.5, p * 100) + '%' } })),
          U.el('span', { class: 'val' }, p == null ? '' : p.toFixed(2))));
      }
      meta.innerHTML = '';
      if (res) {
        meta.append(U.el('span', {}, (res.ms / 1000).toFixed(2) + ' s'), res.live ? U.el('span', { class: 'live' }, '● live') : U.el('span', { class: 'rec' }, 'recorded'));
        outView.innerHTML = jsonHtml(Object.fromEntries(ps));
        outView.classList.add('on');
      } else {
        if (asking) meta.append(U.el('span', { class: 'asking' }, 'asking the model…'));
        outView.innerHTML = ''; outView.classList.remove('on');
      }
    }

    // Steps 1 and 3 ask, every time they are reached; steps 0 and 2 show the question with no answer.
    async function show(s) {
      shown = s;
      const which = s >= 2 && hasB ? 'b' : 'a', n = ++ticket;
      renderState(which);
      if (s !== 1 && s !== 3) return renderOut(null, false);
      renderOut(null, true);
      let res;
      try { res = await ask(round, which); } catch (e) {
        if (n === ticket) meta.innerHTML = '<span class="rec">no answer: ' + esc(e.message || e) + '</span>';
        return;
      }
      last[which] = res;
      if (alive && n === ticket) renderOut(res, false);
    }

    renderState('a'); renderOut(null, false);
    const pic = stateView.querySelector('img');
    return {
      steps: hasB ? 3 : 1,
      step(s) { if (s !== shown) show(s); },
      enter() { alive = true; if (pic) pic.decoding = 'async'; },
      leave() { alive = false; ticket++; shown = -1; },
      table() {
        const rows = ['a', 'b'].filter((w) => last[w]).map((w) => {
          const [l, p] = R.headline(round, last[w].response.answers[qid]);
          return `<tr><td>${w}</td><td>${esc(l)}</td><td>${p.toFixed(2)}</td></tr>`;
        });
        return `<table><tr><th>State</th><th>Answer</th><th>Probability</th></tr>${rows.join('')}</table>`;
      },
    };
  };
})();
