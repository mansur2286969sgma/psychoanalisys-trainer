import type { LiveMoment } from "@/lib/api";
import { patientSex } from "@/lib/speech";

export type FigureMood = LiveMoment | "calm" | "listening" | "thinking";
export const FIGURES = [["armchair", "В кресле"], ["silhouette", "Силуэт"]] as const;
export type FigureKind = (typeof FIGURES)[number][0];
type FigureProps = { gender: string; age: number; mood: FigureMood; speaking: boolean };

const HAIR = {
  short: { back: "", front: "M-41 -4 C-45 -34 -36 -58 -2 -58 C34 -59 46 -36 41 -4 C38 -16 36 -22 30 -29 C14 -24 -12 -24 -26 -33 C-34 -26 -38 -16 -41 -4Z" },
  bob: { back: "M-45 -8 C-50 -62 50 -62 45 -8 C47 16 46 34 40 44 L-40 44 C-46 34 -47 16 -45 -8Z", front: "M-41 4 C-46 -58 46 -58 41 4 C38 -12 30 -24 10 -34 C-2 -22 -26 -16 -34 -14 C-38 -8 -40 -2 -41 4Z" },
  long: { back: "M-45 -8 C-50 -64 50 -64 45 -8 C46 24 56 46 54 78 Q40 90 26 84 L-26 84 Q-40 90 -54 78 C-56 46 -46 24 -45 -8Z", front: "M-41 4 C-46 -58 46 -58 41 4 C38 -12 30 -24 10 -34 C-2 -22 -26 -16 -34 -14 C-38 -8 -40 -2 -41 4Z" },
  bun: { back: "M-14 -55 A14 14 0 1 1 14 -55 A14 14 0 1 1 -14 -55Z M-43 -4 C-46 -58 46 -58 43 -4 C43 8 40 14 38 18 L-38 18 C-40 14 -43 8 -43 -4Z", front: "M-41 -2 C-44 -56 44 -56 41 -2 C36 -22 20 -34 0 -35 C-20 -34 -36 -22 -41 -2Z" },
};

// Причёска показывает пол и возраст из кейса.
const hairStyle = (gender: string, age: number) => patientSex(gender) !== "female" ? "short" : age < 30 ? "long" : age < 60 ? "bob" : "bun";

export function PatientFigure({ kind, ...props }: FigureProps & { kind: FigureKind }) {
  return kind === "armchair" ? <Armchair {...props} /> : <Silhouette {...props} />;
}

/** Силуэт: состояние видно по позе и цвету. */
function Silhouette({ gender, age, mood, speaking }: FigureProps) {
  const style = hairStyle(gender, age);
  const hair = HAIR[style];
  return <svg className="patient-figure" viewBox="4 14 232 218" aria-hidden="true" data-mood={mood} data-speaking={speaking} data-senior={age >= 60}>
    <g className="pf-body">
      {hair.back && <g className="pf-head"><path className="pf-hair" transform="translate(120 100) scale(1.12)" d={hair.back} /></g>}
      <path className="pf-top" d="M18 232 C20 184 62 172 96 166 L144 166 C178 172 220 184 222 232Z" />
      <path className="pf-skin" d="M100 130 L100 164 C106 180 134 180 140 164 L140 130Z" />
      <g className="pf-head"><g transform="translate(120 100) scale(1.12)">
        {(style === "short" || style === "bun") && <><ellipse className="pf-skin" cx="-41" cy="4" rx="6" ry="9" /><ellipse className="pf-skin" cx="41" cy="4" rx="6" ry="9" /></>}
        <path className="pf-skin" d="M-40 -10 C-40 -50 40 -50 40 -10 C40 26 24 50 0 50 C-24 50 -40 26 -40 -10Z" />
        <path className="pf-hair pf-fringe" d={hair.front} />
      </g></g>
      <g className="pf-arms pf-tears">
        <path className="pf-sleeve" d="M52 236 L84 162 M188 236 L156 162" />
        <ellipse className="pf-hand" cx="96" cy="130" rx="15" ry="25" transform="rotate(18 96 130)" /><ellipse className="pf-hand" cx="144" cy="130" rx="15" ry="25" transform="rotate(-18 144 130)" />
      </g>
      <g className="pf-arms pf-doubt"><path className="pf-sleeve" d="M196 236 L152 172" /><ellipse className="pf-hand" cx="143" cy="160" rx="14" ry="13" /></g>
      <g className="pf-arms pf-anger"><path className="pf-sleeve" d="M34 196 Q92 214 168 214" /><path className="pf-edge" d="M206 196 Q150 206 104 226" /><path className="pf-sleeve" d="M206 196 Q150 206 104 226" /></g>
    </g>
    <g className="pf-voice"><path d="M190 88 Q202 106 190 124" /><path d="M208 76 Q226 106 208 136" /></g>
  </svg>;
}

const LOOKS = {
  long: { skin: "#d8a27c", shade: "#c38c66", hair: "#221c1b", top: "#c98a4b", sleeve: "#b3773b", legs: "#3b4a5a" },
  bob: { skin: "#e8b99a", shade: "#d9a384", hair: "#4a3228", top: "#2f6b5e", sleeve: "#245649", legs: "#39474a" },
  bun: { skin: "#ecc5ab", shade: "#dbae92", hair: "#b9b6b0", top: "#8a5a6c", sleeve: "#744959", legs: "#4a4550" },
  short: { skin: "#dfae8c", shade: "#cc9876", hair: "#2e2723", top: "#4d6f8c", sleeve: "#3f5d77", legs: "#3a4248" },
  gray: { skin: "#d9a683", shade: "#c4906d", hair: "#a5a29c", top: "#7a6a4a", sleeve: "#66583d", legs: "#45423c" },
};
type Pose = LiveMoment | "calm" | "speaking";
const FACES: Record<Pose, { brows: string; mouth: string; closedEyes?: string }> = {
  calm: { brows: "M-24 -13 Q-16 -17 -8 -14 M8 -14 Q16 -17 24 -13", mouth: "M-9 25 Q0 29 9 25" },
  speaking: { brows: "M-24 -13 Q-16 -17 -8 -14 M8 -14 Q16 -17 24 -13", mouth: "M-9 25 Q0 29 9 25" },
  silence: { brows: "M-24 -9 Q-16 -13 -8 -12 M8 -12 Q16 -13 24 -9", mouth: "M-8 27 L8 27", closedEyes: "M-22 1 Q-15 5 -9 1 M9 1 Q15 5 22 1" },
  tears: { brows: "M-25 -8 Q-17 -13 -8 -18 M8 -18 Q17 -13 25 -8", mouth: "M-10 30 Q0 22 10 30", closedEyes: "M-22 2 Q-15 -3 -9 2 M9 2 Q15 -3 22 2" },
  anger: { brows: "M-25 -17 L-7 -9 M7 -9 L25 -17", mouth: "M-11 28 Q0 23 11 28" },
  doubt: { brows: "M-24 -10 L-8 -10 M8 -18 Q17 -25 25 -17", mouth: "M-9 28 Q2 27 11 22" },
};
// Рукава и кисти рук для каждой позы.
const ARMS: Record<Pose, { sleeves: string[]; hands: [number, number][] }> = {
  calm: { sleeves: ["M126 144 L110 190 L146 214", "M194 144 L210 190 L174 214"], hands: [[150, 216], [170, 216]] },
  speaking: { sleeves: ["M126 144 L110 190 L146 214"], hands: [[151, 216]] },
  silence: { sleeves: ["M126 153 L114 200 L150 234", "M194 153 L206 200 L170 234"], hands: [[155, 240], [166, 240]] },
  tears: { sleeves: ["M126 152 L112 186 L138 124", "M194 152 L208 186 L182 124"], hands: [] },
  anger: { sleeves: ["M194 144 L208 186 L140 180", "M126 144 L112 188 L182 192"], hands: [[130, 178], [190, 190]] },
  doubt: { sleeves: ["M126 144 L112 196 L182 204", "M194 144 L204 192 L178 132"], hands: [[190, 204]] },
};

/** Пациент в кресле: состояние видно по лицу, рукам и осанке. */
function Armchair({ gender, age, mood, speaking }: FigureProps) {
  const style = hairStyle(gender, age);
  const look = LOOKS[style === "short" && age >= 60 ? "gray" : style];
  const hair = HAIR[style];
  const pose: Pose = mood === "calm" || mood === "listening" || mood === "thinking" ? (speaking ? "speaking" : "calm") : mood;
  const face = FACES[pose];
  const arms = ARMS[pose];
  const gaze = mood === "thinking" ? "translate(-5 -3)" : mood === "doubt" ? "translate(5 0)" : undefined;
  const line = { fill: "none", stroke: "#172b28", strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  const sleeve = { fill: "none", stroke: look.sleeve, strokeWidth: 20, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return <svg className="patient-figure is-seated" viewBox="30 16 260 322" aria-hidden="true" data-mood={mood} data-speaking={speaking}>
    <ellipse cx="160" cy="327" rx="128" ry="9" fill="#e3eae1" />
    <path d="M74 318 L80 296 M246 318 L240 296" stroke="#8a6f55" strokeWidth="9" strokeLinecap="round" />
    <rect x="66" y="76" width="188" height="200" rx="44" fill="#cddacd" />
    <rect x="70" y="226" width="180" height="74" rx="14" fill="#dfe8de" />
    <path d="M142 226 L130 244 L132 306 M178 226 L190 244 L188 306" {...sleeve} stroke={look.legs} strokeWidth="29" />
    <path d="M116 324 q0 -14 16 -14 q16 0 16 14Z M172 324 q0 -14 16 -14 q16 0 16 14Z" fill="#172b28" />
    <g className="pf-body">
      {hair.back && <g className="ps-head"><path transform="translate(160 78) scale(.72)" d={hair.back} fill={look.hair} /></g>}
      <g className="ps-torso">
        <rect x="150" y="104" width="20" height="28" rx="8" fill={look.shade} />
        <path d="M118 140 C120 126 140 122 150 121 Q160 131 170 121 C180 122 200 126 202 140 L198 228 L122 228Z" fill={look.top} />
      </g>
      <g className="ps-head"><g transform="translate(160 78) scale(.72)">
        {(style === "short" || style === "bun") && <path d="M-47 4 a6 9 0 1 0 12 0 a6 9 0 1 0 -12 0Z M35 4 a6 9 0 1 0 12 0 a6 9 0 1 0 -12 0Z" fill={look.shade} />}
        <path d="M-40 -10 C-40 -50 40 -50 40 -10 C40 26 24 50 0 50 C-24 50 -40 26 -40 -10Z" fill={look.skin} />
        <path d={face.brows} {...line} />
        {face.closedEyes ? <path d={face.closedEyes} {...line} />
          : <g transform={gaze}><g className="ps-eyes" fill="#172b28"><ellipse cx="-15" cy="0" rx="4" ry="4.4" /><ellipse cx="15" cy="0" rx="4" ry="4.4" /></g></g>}
        <path d="M1 6 Q5 13 -1 14" {...line} stroke={look.shade} />
        {speaking && pose !== "tears" ? <path className="ps-talk" d="M-11 23 Q0 21 11 23 Q8 34 0 34 Q-8 34 -11 23Z" fill="#7c2f2a" /> : <path d={face.mouth} {...line} />}
        {style === "bun" && <g {...line} strokeWidth={2.4}><circle cx="-15" cy="1" r="11" /><circle cx="15" cy="1" r="11" /><path d="M-4 0 Q0 -3 4 0" /></g>}
        <path d={hair.front} fill={look.hair} stroke={look.hair} strokeWidth="3" strokeLinejoin="round" />
      </g></g>
      <g key={pose} className="ps-arms">
        {arms.sleeves.map(path => <path key={path} d={path} {...sleeve} />)}
        {arms.hands.map(([x, y]) => <circle key={x} cx={x} cy={y} r="9.5" fill={look.skin} />)}
        {pose === "speaking" && <g className="ps-gesture"><path d="M194 144 L214 186 L232 150" {...sleeve} /><circle cx="236" cy="139" r="10" fill={look.skin} /></g>}
        {pose === "tears" && <g fill={look.shade}><ellipse cx="144" cy="103" rx="10" ry="15" transform="rotate(16 144 103)" /><ellipse cx="176" cy="103" rx="10" ry="15" transform="rotate(-16 176 103)" /></g>}
        {pose === "doubt" && <ellipse cx="175" cy="118" rx="9" ry="10" fill={look.shade} />}
      </g>
    </g>
    <path d="M42 202 a20 20 0 0 1 44 0 V282 a20 20 0 0 1 -44 0Z M234 202 a20 20 0 0 1 44 0 V282 a20 20 0 0 1 -44 0Z" fill="#b9c9ba" />
  </svg>;
}
