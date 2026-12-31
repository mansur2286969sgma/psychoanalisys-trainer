import type { LiveMoment } from "@/lib/api";
import { patientSex } from "@/lib/speech";

export type FigureMood = LiveMoment | "calm" | "listening" | "thinking";

const HAIR = {
  short: { back: "", front: "M-41 -4 C-45 -34 -36 -58 -2 -58 C34 -59 46 -36 41 -4 C38 -16 36 -22 30 -29 C14 -24 -12 -24 -26 -33 C-34 -26 -38 -16 -41 -4Z" },
  bob: { back: "M-45 -8 C-50 -62 50 -62 45 -8 C47 16 46 34 40 44 L-40 44 C-46 34 -47 16 -45 -8Z", front: "M-41 4 C-46 -58 46 -58 41 4 C38 -12 30 -24 10 -34 C-2 -22 -26 -16 -34 -14 C-38 -8 -40 -2 -41 4Z" },
  long: { back: "M-45 -8 C-50 -64 50 -64 45 -8 C46 24 56 46 54 78 Q40 90 26 84 L-26 84 Q-40 90 -54 78 C-56 46 -46 24 -45 -8Z", front: "M-41 4 C-46 -58 46 -58 41 4 C38 -12 30 -24 10 -34 C-2 -22 -26 -16 -34 -14 C-38 -8 -40 -2 -41 4Z" },
  bun: { back: "M-14 -55 A14 14 0 1 1 14 -55 A14 14 0 1 1 -14 -55Z M-43 -4 C-46 -58 46 -58 43 -4 C43 8 40 14 38 18 L-38 18 C-40 14 -43 8 -43 -4Z", front: "M-41 -2 C-44 -56 44 -56 41 -2 C36 -22 20 -34 0 -35 C-20 -34 -36 -22 -41 -2Z" },
};

/** Силуэт пациента: поза и цвет показывают состояние, причёска — пол и возраст из кейса. */
export function PatientFigure({ gender, age, mood, speaking }: { gender: string; age: number; mood: FigureMood; speaking: boolean }) {
  const style = patientSex(gender) !== "female" ? "short" : age < 30 ? "long" : age < 60 ? "bob" : "bun";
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
