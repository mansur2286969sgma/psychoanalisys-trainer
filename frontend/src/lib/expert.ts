/** Versioned, curated educational rules. No clinical probabilities or diagnoses. */
export type Locale = "ru" | "en" | "kk";
export type Localized = Record<Locale, string>;
export const text = (ru: string, en: string, kk: string): Localized => ({ ru, en, kk });
export const knowledgeVersion = "freud-1.0.0";
export const sources = {
  repression: { title: "Sigmund Freud — Repression (1915), Standard Edition XIV", url: "https://www.freud.org.uk/schools/resources/what-is-the-unconscious/" },
  dreams: { title: "Sigmund Freud — The Interpretation of Dreams (1900), chapters II & VI", url: "https://www.freud.org.uk/schools/resources/the-interpretation-of-dreams/freuds-method-for-interpreting-dreams/" },
  work: { title: "Sigmund Freud — The Interpretation of Dreams (1900), chapter VI", url: "https://psychclassics.yorku.ca/Freud/Dreams/dreams6a.htm" },
  repetition: { title: "Sigmund Freud — Remembering, Repeating and Working-Through (1914), Standard Edition XII", url: "https://marcuse.faculty.history.ucsb.edu/classes/201/articles/1914FreudRemembering.pdf" },
  transference: { title: "Sigmund Freud — The Dynamics of Transference (1912), Standard Edition XII", url: "https://www.lutecium.org/ftp/Freud/pdf/1912_dynamics_of_transference.pdf" },
  structure: { title: "Sigmund Freud — The Ego and the Id (1923), Standard Edition XIX", url: "https://www.freud.org.uk/schools/resources/what-is-the-unconscious/the-unconscious-frequently-asked-questions/" },
};
export const facts = [
  { id: "avoidance", label: text("Смена темы при обсуждении трудного переживания", "Changing the subject around a difficult experience", "Қиын сезімді талқылағанда тақырыпты ауыстыру") },
  { id: "distress", label: text("Тревога при приближении к этой теме", "Distress when approaching this subject", "Осы тақырыпқа жақындағанда мазасыздану") },
  { id: "memoryGap", label: text("Пробел в воспоминаниях об эмоционально значимом событии", "A memory gap concerning an emotionally significant event", "Эмоциялық маңызды оқиғаны еске түсірудегі үзіліс") },
  { id: "relationshipRepeat", label: text("Повторение похожего конфликта в разных отношениях", "A similar conflict repeated across relationships", "Әртүрлі қарым-қатынаста ұқсас қақтығыстың қайталануы") },
  { id: "analystPattern", label: text("Прежний тип отношений повторяется с аналитиком", "An earlier relationship pattern recurs with the analyst", "Бұрынғы қарым-қатынас үлгісінің аналитикпен қайталануы") },
  { id: "dream", label: text("В материале есть сновидение", "The material includes a dream", "Материалда түс көру сипатталған") },
  { id: "associations", label: text("Приведены собственные ассоциации к сновидению", "The dreamer's own associations are available", "Түс көрушінің өз ассоциациялары берілген") },
  { id: "mergedImages", label: text("Один образ сна объединяет несколько людей или событий", "One dream image combines several people or events", "Түстегі бір бейне бірнеше адамды не оқиғаны біріктіреді") },
  { id: "shiftedAffect", label: text("Сильное чувство связано с второстепенной деталью сна", "Strong emotion attaches to a minor dream detail", "Күшті сезім түстің елеусіз бөлшегімен байланысты") },
  { id: "desireProhibition", label: text("Желание сталкивается с внутренним запретом", "A wish conflicts with an internal prohibition", "Тілек ішкі тыйыммен қайшылыққа түседі") },
  { id: "selfCriticism", label: text("Выражены вина и суровая самокритика", "Guilt and harsh self-criticism are present", "Кінә сезімі мен қатал өзін-өзі сынау байқалады") },
] as const;
export type FactId = typeof facts[number]["id"];
export type Observation = { fact: FactId; value: "yes" | "no" | "unknown" };
export type Rule = {
  id: string; name: Localized; definition: Localized; question: Localized;
  alternative: Localized; required: FactId[]; source: keyof typeof sources;
  aliases: string[];
};
export const rules: Rule[] = [
  { id: "resistance", name: text("Сопротивление", "Resistance", "Қарсылық"),
    definition: text("В модели Фрейда сопротивление препятствует исследованию бессознательного материала. Избегание темы само по себе его не доказывает.", "In Freud's model, resistance obstructs exploration of unconscious material. Avoidance alone does not establish it.", "Фрейд моделінде қарсылық бейсаналық материалды зерттеуге кедергі жасайды. Тақырыптан жалтару оны өздігінен дәлелдемейді."),
    question: text("Что меняется в переживаниях, когда разговор приближается к этой теме?", "What changes emotionally as the conversation approaches this subject?", "Әңгіме осы тақырыпқа жақындағанда сезімдер қалай өзгереді?"),
    alternative: text("Усталость, недоверие или нежелание обсуждать тему также могут объяснять избегание.", "Fatigue, lack of trust or a preference for privacy may also explain avoidance.", "Жалтаруды шаршау, сенімсіздік немесе жеке шекараны сақтау да түсіндіруі мүмкін."), required: ["avoidance", "distress"], source: "repetition", aliases: ["сопротивлен", "resistance", "қарсылық"] },
  { id: "repression", name: text("Вытеснение", "Repression", "Ығыстыру"),
    definition: text("Фрейд описывал вытеснение как удержание неприемлемого психического содержания вне сознания. Пробел памяти не позволяет установить его причину.", "Freud described repression as keeping unacceptable mental content outside consciousness. A memory gap does not establish its cause.", "Фрейд ығыстыруды қабылданбайтын психикалық мазмұнды санадан тыс ұстау деп сипаттады. Есте сақтау үзілісі оның себебін анықтамайды."),
    question: text("Какие ассоциации возникают вокруг пробела, без попыток восстановить предполагаемые события?", "What associations arise around the gap, without trying to reconstruct presumed events?", "Болжамды оқиғаларды қалпына келтіруге тырыспай, осы үзіліске қатысты қандай ассоциациялар пайда болады?"),
    alternative: text("Обычное забывание, стресс и неполнота рассказа остаются альтернативами.", "Ordinary forgetting, stress and an incomplete account remain alternatives.", "Қалыпты ұмыту, күйзеліс және толық емес әңгіме балама түсіндірмелер болып қалады."), required: ["memoryGap", "distress"], source: "repression", aliases: ["вытеснен", "repression", "ығыстыр"] },
  { id: "repetition", name: text("Повторение", "Repetition", "Қайталау"),
    definition: text("В работе 1914 года Фрейд связывает повторение с разыгрыванием прежних способов отношений вместо их припоминания.", "In his 1914 paper, Freud links repetition to enacting earlier relational patterns instead of remembering them.", "1914 жылғы еңбегінде Фрейд қайталауды бұрынғы қатынас үлгілерін еске алудың орнына әрекетте қайта жаңғыртумен байланыстырады."),
    question: text("Что остаётся одинаковым и что отличается в этих отношениях?", "What stays the same and what differs across these relationships?", "Бұл қарым-қатынастарда не ұқсас және не өзгеше?"),
    alternative: text("Похожие обстоятельства и усвоенные привычки также могут приводить к повторению.", "Similar circumstances and learned habits can also produce repetition.", "Ұқсас жағдайлар мен қалыптасқан әдеттер де қайталануға әкелуі мүмкін."), required: ["relationshipRepeat"], source: "repetition", aliases: ["повторен", "повторя", "repetition", "repeating", "қайтал"] },
  { id: "transference", name: text("Перенос", "Transference", "Тасымалдау"),
    definition: text("В теории Фрейда прежние ожидания и чувства могут актуализироваться в отношениях с аналитиком. Важен контекст этих отношений.", "In Freud's theory, earlier expectations and feelings may become active in the relationship with the analyst. That relationship's context matters.", "Фрейд теориясында бұрынғы үміттер мен сезімдер аналитикпен қарым-қатынаста жандануы мүмкін. Осы қатынастың мәнмәтіні маңызды."),
    question: text("Как ожидания от аналитика соотносятся с прежними отношениями и его реальным поведением?", "How do expectations of the analyst relate to earlier relationships and the analyst's actual behaviour?", "Аналитикке қатысты үміттер бұрынғы қатынастармен және оның нақты әрекетімен қалай байланысты?"),
    alternative: text("Реальное поведение аналитика также может объяснять реакцию.", "The analyst's actual behaviour may also explain the response.", "Реакцияны аналитиктің нақты әрекеті де түсіндіруі мүмкін."), required: ["relationshipRepeat", "analystPattern"], source: "transference", aliases: ["перенос", "transference", "тасымалда"] },
  { id: "dreamwork", name: text("Работа сновидения", "Dream-work", "Түс жұмысы"),
    definition: text("Фрейд различал явное содержание сна и скрытые мысли. Интерпретация требует ассоциаций сновидца; универсальный словарь символов недостаточен.", "Freud distinguished manifest dream content from latent thoughts. Interpretation requires the dreamer's associations; a universal symbol dictionary is insufficient.", "Фрейд түстің айқын мазмұны мен жасырын ойларын ажыратты. Түсіндіру үшін түс көрушінің ассоциациялары қажет; әмбебап символдар сөздігі жеткіліксіз."),
    question: text("Какие личные ассоциации возникают к каждой детали сна?", "What personal associations arise for each dream detail?", "Түстің әр бөлшегіне қатысты қандай жеке ассоциациялар пайда болады?"),
    alternative: text("Недавние впечатления и буквальное содержание также следует учитывать.", "Recent experiences and literal content should also be considered.", "Жуырдағы әсерлер мен түстің тікелей мазмұнын да ескеру қажет."), required: ["dream", "associations"], source: "dreams", aliases: ["сновиден", "dream", "түс жұмысы"] },
  { id: "condensation", name: text("Сгущение", "Condensation", "Қоюлану"),
    definition: text("Сгущение — объединение нескольких ассоциативных цепочек в одном образе сна в модели Фрейда.", "Condensation combines several associative chains within a single dream image in Freud's model.", "Фрейд моделінде қоюлану бірнеше ассоциациялық тізбектің түстегі бір бейнеге бірігуін білдіреді."),
    question: text("Какие разные люди или события связаны с этим образом в ассоциациях сновидца?", "Which different people or events connect to this image in the dreamer's associations?", "Түс көрушінің ассоциацияларында осы бейнемен қандай адамдар не оқиғалар байланысады?"),
    alternative: text("Сходство образов может быть буквальным или случайным.", "Similar imagery may be literal or coincidental.", "Бейнелердің ұқсастығы тікелей немесе кездейсоқ болуы мүмкін."), required: ["dream", "associations", "mergedImages"], source: "work", aliases: ["сгущен", "condensation", "қоюлан"] },
  { id: "displacement", name: text("Смещение в сновидении", "Dream displacement", "Түстегі ығысу"),
    definition: text("В работе сновидения Фрейд описывал перенос психической значимости с важных мыслей на второстепенные элементы.", "In dream-work, Freud described a shift of psychical significance from important thoughts to secondary elements.", "Түс жұмысында Фрейд психикалық маңыздың негізгі ойлардан қосалқы элементтерге ауысуын сипаттады."),
    question: text("С чем связан необычно сильный аффект в собственных ассоциациях сновидца?", "What connects to the unusually strong affect in the dreamer's own associations?", "Түс көрушінің ассоциацияларында ерекше күшті сезім немен байланысты?"),
    alternative: text("Эмоциональная деталь может иметь прямое личное значение.", "The emotional detail may have direct personal significance.", "Эмоциялық бөлшектің тікелей жеке маңызы болуы мүмкін."), required: ["dream", "associations", "shiftedAffect"], source: "work", aliases: ["смещен", "displacement", "ығысу"] },
  { id: "conflict", name: text("Конфликт Я и Сверх-Я", "Ego–superego conflict", "Мен мен Жоғарғы Мен қақтығысы"),
    definition: text("В структурной модели Фрейда Сверх-Я связано с внутренними требованиями и запретами. Конфликт желания и запрета — возможная учебная гипотеза.", "In Freud's structural model, the superego relates to internal demands and prohibitions. A wish–prohibition conflict is a possible educational hypothesis.", "Фрейдтің құрылымдық моделінде Жоғарғы Мен ішкі талаптар мен тыйымдарға байланысты. Тілек пен тыйым қайшылығы — ықтимал оқу болжамы."),
    question: text("Чьи требования слышатся в самокритике и какое желание им противостоит?", "Whose demands appear in the self-criticism, and what wish conflicts with them?", "Өзін-өзі сынауда кімнің талаптары байқалады және оларға қандай тілек қарсы келеді?"),
    alternative: text("Вина может быть соразмерной конкретному поступку или текущим требованиям среды.", "Guilt may be proportionate to a specific action or current social demands.", "Кінә сезімі нақты әрекетке не қазіргі орта талаптарына сай болуы мүмкін."), required: ["desireProhibition", "selfCriticism"], source: "structure", aliases: ["сверх-я", "сверх я", "superego", "superego conflict", "жоғарғы мен"] },
];
export function infer(observations: Observation[]) {
  const values = new Map(observations.map(o => [o.fact, o.value]));
  return rules.map(rule => {
    const matched = rule.required.filter(id => values.get(id) === "yes");
    const contradicted = rule.required.filter(id => values.get(id) === "no");
    const missing = rule.required.filter(id => !values.has(id) || values.get(id) === "unknown");
    return { ruleId: rule.id, matched, contradicted, missing,
      status: contradicted.length ? "unsupported" : missing.length ? "insufficient" : "supported" };
  });
}
export function evaluateHypothesis(hypothesis: string, selectedRuleIds: string[]) {
  const normalized = hypothesis.toLocaleLowerCase();
  const expected = rules.filter(rule => selectedRuleIds.includes(rule.id));
  const identified = expected.filter(rule => rule.aliases.some(alias => normalized.includes(alias)));
  const missing = expected.filter(rule => !identified.includes(rule));
  // This measures concept naming only, not clinical reasoning or correctness.
  const score = expected.length ? Math.round(100 * identified.length / expected.length) : 0;
  return { score, identified: identified.map(r => r.id), missing: missing.map(r => r.id) };
}
