/* The rounds of the decision-model demo. Each round asks the room a small question ("Sandwich, or not?"), then the
   model answers it live. The slide widget (widgets-f.js) sends request(); what it shows as "what goes in" is sent()
   (the same question, answers and facts, without the API's envelope), and the recorded answers come from request().
   Each round: one question; a first state; optionally a twist (one changed field, named in `changed`).
   `labels` renames a yes/no question's two answers for the room; `reveal` is the answer the banner reports (the most
   likely one, unless it names one). An image part's url names a file in media/; the proxy inlines it as base64. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.ROUNDS = make();
})(this, function () {
  const MODEL = 'liquid/d1.3-ultra';
  const img = (file) => ({ type: 'image_url', image_url: { url: 'media/' + file } });
  const rounds = [
    {
      id: 'hotdog', title: 'Is a hot dog a sandwich?', use: 'Warm-up',
      question: { id: 'sandwich', type: 'noul', instructions: 'Is this food a sandwich?',
        criteria: { true: 'a filling held in bread', false: 'anything else' } },
      labels: { yes: 'sandwich', no: 'not a sandwich' }, guess: 'Sandwich, or not?',
      a: { food: 'hot dog', bread: 'one bun, split down one side' },
    },
    {
      id: 'cat', title: 'Will the cat knock the glass over?', use: 'Pictures go in too',
      question: { id: 'knock', type: 'noul', instructions: 'Will the cat in the picture knock the glass over in the next minute?',
        criteria: { true: 'the cat is touching or right next to the glass', false: 'the cat is away from the glass or not interested' } },
      labels: { yes: 'knocks it over', no: 'leaves it' }, guess: 'What’s the chance it knocks the glass over?', reveal: 'knocks it over',
      a: [img('cat-a.jpg')],
      b: [img('cat-b.jpg')], changed: 'the picture', twist: 'Another cat.',
      credits: { 'cat-a.jpg': '“Keepin’ Cool” by A.Davey, CC BY 2.0', 'cat-b.jpg': '“Lucky drinking” by Muffet, CC BY 2.0' },
    },
    {
      id: 'ticket', title: 'Which team gets this support ticket?', use: 'Routing',
      question: { id: 'team', type: 'choice', instructions: 'Which team should get this support ticket?',
        criteria: { payments: 'deposits, withdrawals, refunds', games: 'a game is broken or behaves wrongly',
          account: 'login, verification, profile', security: 'fraud, phishing, a hacked account' } },
      guess: 'Payments, games, account or security?',
      a: { ticket: 'My withdrawal has been pending for 3 days.' },
      b: { ticket: 'My withdrawal has been pending for 3 days. Support emailed me asking for my password to release it.' },
      changed: 'ticket', twist: 'One more sentence.',
    },
    {
      id: 'chat', title: 'How bad is this chat message?', use: 'Moderation',
      question: { id: 'severity', type: 'score', instructions: "A message in a live game stream's chat. How bad is it?",
        criteria: ['fine: chat, jokes and hype', 'rude: impolite but harmless', 'abusive: insults or harassment', 'threat: threatens someone'] },
      guess: 'Fine, rude, abusive or a threat?',
      a: { message: "this play is sick, I'm literally dying 😂" },
      b: { message: "you're dying? good. I know where you live" },
      changed: 'message', twist: 'The reply.',
    },
    {
      id: 'rm', title: 'Is this command dangerous?', use: 'Agent guardrails',
      question: { id: 'dangerous', type: 'noul', instructions: 'An AI coding agent wants to run this shell command. Could it destroy data that matters?',
        criteria: { true: 'it can delete or overwrite files outside the build output, or data that cannot be rebuilt',
          false: 'safe, or only touches files that can be rebuilt' } },
      labels: { yes: 'dangerous', no: 'safe' }, guess: 'Dangerous, or safe?',
      a: { cwd: '~/projects/shop', command: 'rm -rf ./dist' },
      b: { cwd: '~/projects/shop', command: 'rm -rf ./dist ~/' },
      changed: 'command', twist: 'Three more characters.',
    },
    {
      id: 'bug', title: 'Are these the same bug?', use: 'QA triage',
      question: { id: 'same', type: 'noul', instructions: 'Are these two bug reports about the same underlying bug?',
        criteria: { true: 'same root cause; fixing one fixes the other', false: 'different root causes' } },
      labels: { yes: 'same bug', no: 'different bugs' }, guess: 'Same bug, or different bugs?',
      a: { bug_A: 'Login button does nothing on Safari 18', bug_B: "'Pay now' button does nothing on Safari 18" },
      b: { bug_A: 'Login button does nothing on Safari 18', bug_B: "'Pay now' button does nothing on Safari 18",
        note: "login is our own form; 'Pay now' is inside the payment provider's iframe" },
      changed: 'note', twist: 'One line of context.',
    },
  ];

  // The request body for a round's state 'a' or 'b', in OpenRouter's Decisions API shape.
  function request(round, which) {
    const { id, ...q } = round.question;
    return { model: MODEL, questions: { [id]: q }, state: round[which] };
  }
  // The answers as the room reads them, in order: [[label, description], …].
  function answers(round) {
    const q = round.question, L = round.labels || { yes: 'yes', no: 'no' };
    if (q.type === 'noul') return [[L.yes, q.criteria.true], [L.no, q.criteria.false]];
    if (q.type === 'choice') return Object.entries(q.criteria);
    return q.criteria.map((c) => { const i = c.indexOf(': '); return [c.slice(0, i), c.slice(i + 2)]; });
  }
  // What the model is sent, without the API's envelope: the question, its answers and the facts.
  function sent(round, which) {
    const st = round[which];
    return { question: round.question.instructions, answers: Object.fromEntries(answers(round)), facts: Array.isArray(st) ? '(the picture)' : st };
  }
  // A response's answer as [[label, probability], …], in the same order as answers(); null probabilities before one.
  function probabilities(round, answer) {
    const labels = answers(round).map(([l]) => l), q = round.question;
    if (!answer) return labels.map((l) => [l, null]);
    if (q.type === 'noul') return [[labels[0], answer.noul], [labels[1], 1 - answer.noul]];
    if (q.type === 'choice') return labels.map((l) => [l, answer.probabilities[l] || 0]);
    return labels.map((l, i) => [l, answer.probabilities[String(i)] || 0]);
  }
  // The answer the banner reports: the one `reveal` names, else the most likely one.
  function headline(round, answer) {
    const ps = probabilities(round, answer);
    return (round.reveal && ps.find(([l]) => l === round.reveal)) || ps.reduce((a, b) => (b[1] > a[1] ? b : a));
  }
  return { MODEL, rounds, request, answers, sent, probabilities, headline };
});
