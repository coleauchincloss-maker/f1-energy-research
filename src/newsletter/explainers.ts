// "Engineering explained": one short piece per newsletter issue, in order.
//
// CHECK BEFORE SENDING: figures here are the widely published ones (2014–2025:
// MGU-K up to 120 kW, 4 MJ deployed and 2 MJ harvested by the MGU-K per lap;
// 2026: MGU-K up to 350 kW, no MGU-H, fully sustainable fuel). Confirm each
// against the FIA Technical Regulations you use for src/config/regs.ts, and
// keep the two consistent.

export interface Explainer {
  n: number;
  title: string;
  body: string[];
  oneLine: string;
}

export const EXPLAINERS: Explainer[] = [
  {
    n: 1,
    title: 'What is "clipping"?',
    body: [
      "An F1 car's power comes from two places: a 1.6-litre turbocharged V6, and an electric motor on the crankshaft called the MGU-K, fed by a battery. The rules cap how much electrical energy the car can use per lap.",
      'On a long straight the car can spend that energy faster than it can recover it. When the battery hits its limit, the motor stops helping and the car suddenly has much less power. The speed trace flattens, or even drops, with the throttle still fully down. Engineers call it clipping.',
      'Teams fight it with energy management: harvesting more under braking, lifting slightly before corners, and choosing which straights get the electric boost.',
    ],
    oneLine: 'clipping is the moment the battery runs out and the electric boost disappears.',
  },
  {
    n: 2,
    title: 'The MGU-K: a motor and a generator in one',
    body: [
      'MGU-K stands for Motor Generator Unit – Kinetic. It is an electric machine geared to the engine’s crankshaft that works both ways.',
      'Under braking it acts as a generator, turning some of the car’s kinetic energy into electricity for the battery instead of heat in the brakes. On the throttle it acts as a motor, adding power to the wheels.',
      'From 2014 to 2025 it was limited to 120 kW, roughly a sixth of the car’s power. Under the 2026 rules it can deliver up to 350 kW, close to half.',
    ],
    oneLine: 'the MGU-K recovers energy when braking and gives it back as extra power when accelerating.',
  },
  {
    n: 3,
    title: 'The battery (Energy Store)',
    body: [
      'The Energy Store is a lithium-ion battery pack that buffers energy between the MGU-K harvesting it and the MGU-K spending it. It must sit within a minimum and maximum weight and inside the car’s survival cell for safety.',
      'What limits a lap is not how much the battery holds in total, but how much energy the rules let it take in and give out per lap. That is why “state of charge” management, how full the battery is at each point of the lap, is a strategy in itself.',
      'We can’t see the battery from outside. Everything we say about it is inferred from how the car’s speed changes.',
    ],
    oneLine: 'the battery is small; the rules on how much energy it can move per lap are what really matter.',
  },
  {
    n: 4,
    title: 'The MGU-H, and why 2026 dropped it',
    body: [
      'From 2014 to 2025 the power units had a second electric machine, the MGU-H (Heat), on the turbocharger shaft. It recovered energy from the exhaust and could spin the turbo up instantly, which removed turbo lag.',
      'It was extraordinarily efficient but also complex and expensive, and of little use to road cars. The 2026 rules removed it, which is one reason the MGU-K became so much more powerful: it now has to do most of the electrical work alone.',
    ],
    oneLine: 'the MGU-H turned exhaust heat into electricity; it is gone from 2026, so the MGU-K carries the electric load.',
  },
  {
    n: 5,
    title: '2026: half the power is electric',
    body: [
      'The 2026 power unit keeps the 1.6-litre V6 turbo but runs on fully sustainable fuel, drops the MGU-H, and roughly triples the MGU-K’s maximum power. The split between combustion and electric power moves close to 50/50.',
      'More electric power means more energy to recover each lap, and more chance of running out. That is why 2026 cars can be seen slowing at full throttle on long straights, something almost never visible in 2025 data.',
      'The cars also use active aerodynamics, with wings that open on straights to cut drag, which changes how speed builds along a straight.',
    ],
    oneLine: 'the 2026 rules made energy management as important as engine power.',
  },
  {
    n: 6,
    title: 'Braking energy: what is there to recover?',
    body: [
      'A car braking from 320 to 80 km/h sheds a lot of kinetic energy: for an 800 kg car, about 3 MJ in a couple of seconds. Most becomes heat in the brakes.',
      'The MGU-K can only capture a slice of that, limited by its power and by the rules on energy per lap. Tracks with many hard stops give more to recover; tracks with long straights ask for more to spend.',
      'That balance, energy available under braking against energy needed on the straights, is why some circuits suffer from clipping far more than others.',
    ],
    oneLine: 'every braking zone is a chance to refill the battery, but only partly.',
  },
  {
    n: 7,
    title: 'Reading a speed trace like an engineer',
    body: [
      'Power at full throttle goes into two things: speeding the car up (mass × acceleration × speed) and pushing air aside (which grows with speed cubed). Written down: P = m·a·v + ½·ρ·CdA·v³.',
      'From speed alone we can work out acceleration, so if we know mass and air density, the shape of each straight tells us both the power and the drag area. A sudden change of slope partway down a straight means the power changed.',
      'This is the core of how Pit Wall Lab analyses every lap, and why we label results as estimates.',
    ],
    oneLine: 'the curve of speed along a straight encodes both the power and the drag.',
  },
  {
    n: 8,
    title: 'DRS, active aero and drag',
    body: [
      'Drag is the force of the air pushing back on the car. At 300 km/h it takes hundreds of kilowatts just to overcome it.',
      'Until 2025, DRS let a following driver open a flap in the rear wing on certain straights to cut drag. In 2026 that is replaced by active aerodynamics, with front and rear wings changing between a high-downforce corner mode and a low-drag straight mode.',
      'For our analysis, changing drag mid-lap is a complication: it can make a car look more or less powerful than it is. We flag it where we can.',
    ],
    oneLine: 'less drag on the straights means more top speed for the same power.',
  },
  {
    n: 9,
    title: 'Lift and coast',
    body: [
      'Lift and coast means the driver lifts off the throttle a little before the braking point and lets the car roll. It saves fuel and, with an MGU-K, can harvest energy without using the brakes.',
      'It costs a fraction of a second per corner but can pay back on the next straight if the battery would otherwise run out. In 2026, with so much electric power at stake, energy-saving techniques like this become far more common.',
    ],
    oneLine: 'giving up a little time in one place to have energy for the next straight.',
  },
  {
    n: 10,
    title: 'How we check our own numbers',
    body: [
      'Before analysing real laps, we test the method on a simulated car where we know the true answers: its drag, its power, and exactly when its battery runs out. The analysis has to find them.',
      'On real data we use checks: straights must agree with each other, flat-out corners are left out, and any result that fails is shown as approximate. Where speed data simply can’t separate power from drag, as with most 2026 laps, we switch to a measure that doesn’t need drag at all.',
      'Every method, limit and assumption is published on the site’s How it works page.',
    ],
    oneLine: 'a method is only as good as the known answers it can recover.',
  },
];
