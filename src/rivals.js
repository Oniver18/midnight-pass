// =============================================================================
// rivals.js: who you race against, and what they say
// =============================================================================
// There are always two computer-controlled rivals: VIPER and ATLAS.
//
// RIVALS holds the numbers that make each one drive differently. The AICar
// class in cars.js reads these. Tweak them to make a rival easier or harder:
//   top      top speed (metres per second; multiply by 3.6 for km/h)
//   accel    how quickly it speeds up
//   latAcc   how hard it can corner before it has to slow down
//   brake    how hard it brakes for corners
//   apex     how far ahead (metres) it looks to plan corners
//   latRate  how fast it can change lanes
//   weave / weaveF  side-to-side wobble (VIPER is twitchy, ATLAS is calm)
//
// RIVAL_LINES are the speech bubbles that pop up when you pass them
// ("passed"), they pass you ("pass"), or you crash into them ("bump").
// =============================================================================

export const RIVALS = [
  { name: 'VIPER', color: '#e8e2f0', spoiler: true, aggressive: true, seed: 1,
    top: 61, accel: 15.5, latAcc: 33, brake: 30, apex: 90, latRate: 4.5, weave: 0.35, weaveF: 1.3 },
  { name: 'ATLAS', color: '#22d8ff', spoiler: false, aggressive: false, seed: 2,
    top: 61, accel: 15.5, latAcc: 31, brake: 25, apex: 60, latRate: 2.6, weave: 0, weaveF: 0 },
];

export const RIVAL_LINES = {
  VIPER: { // a bit of a show-off who hates losing
    pass: ['Hmph. Try to keep up.', "It's not like I waited for you!", "D-don't get the wrong idea.", 'Hmph. Too slow.'],
    passed: ['W-whatever! I let you pass!', 'Hmph... not bad. For a rookie.', "D-don't look at me like that!"],
    bump: ['Hey! Personal space!', 'W-watch it!'],
  },
  ATLAS: { // polite and friendly
    pass: ['Excuse me!', 'Passing on your left.', 'Pardon me.'],
    passed: ['Nice move!', 'Well driven.', 'Good line!'],
    bump: ['Oops, sorry!', 'Careful now.'],
  },
};

// Voice pitch for the little "blip" sound that plays with each speech bubble.
export const RIVAL_VOICE_PITCH = { VIPER: 1.35, ATLAS: 0.9 };

// What each rival says on the results screen.
export function resultQuotes(playerWon, beatAtlas) {
  return {
    ATLAS: beatAtlas ? '"Good race! You earned that one."' : '"Good race! Well driven."',
    VIPER: playerWon ? '"I-it\'s not like I wanted to win anyway... Good race. Hmph."' : '"Hmph. You did... okay, I guess."',
  };
}

/** Pick a random item from a list. */
export const pickRandom = (list) => list[Math.floor(Math.random() * list.length)];
