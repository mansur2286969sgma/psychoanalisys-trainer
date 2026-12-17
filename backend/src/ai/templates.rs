//! Local case construction, explicitly labelled as templates rather than an LLM.
use crate::models::GeneratedCase;
use uuid::Uuid;

pub fn generate(prompt: &str) -> anyhow::Result<GeneratedCase> {
    let input: serde_json::Value = serde_json::from_str(prompt)?;
    let topic = input["topic"].as_str().unwrap_or("Practice");
    let concept = input["concept"].as_str().unwrap_or("conflict");
    let difficulty = input["difficulty"].as_str().unwrap_or("beginner");
    let lang = match input["language"].as_str() {
        Some("en") => 1,
        Some("kk") => 2,
        _ => 0,
    };
    let seed = Uuid::new_v4().as_u128();
    let age = 23 + (seed % 30) as i64;
    let settings = [
        [
            "после смены работы",
            "after a job change",
            "жұмысын ауыстырғаннан кейін",
        ],
        [
            "после переезда",
            "after moving to a new city",
            "басқа қалаға көшкеннен кейін",
        ],
        [
            "перед важным семейным разговором",
            "before an important family conversation",
            "отбасылық маңызды әңгіме алдында",
        ],
    ];
    let setting = settings[((seed / 31) % 3) as usize][lang];
    let (story, conflict, evidence, alternative) = match concept {
        "transference" => (
            [
                "Клиент ожидает резкой критики от аналитика даже после нейтрального вопроса. Он замечает похожие ожидания в отношениях с отцом и руководителем.",
                "The client expects harsh criticism from the analyst even after a neutral question. They notice similar expectations with their father and manager.",
                "Клиент аналитик бейтарап сұрақ қойса да, одан қатал сын күтеді. Әкесі мен басшысына қатысты да ұқсас күтімді байқайды.",
            ],
            [
                "Потребность в принятии сталкивается с ожиданием осуждения; возможен перенос прежних отношений.",
                "A need for acceptance conflicts with anticipated criticism; transference of earlier relationships is a possibility.",
                "Қабылдану қажеттілігі сын күтуімен қайшы келеді; бұрынғы қатынастардың тасымалдануы ықтимал.",
            ],
            [
                "Ожидает критики после нейтрального вопроса",
                "Expects criticism after a neutral question",
                "Бейтарап сұрақтан кейін сын күтеді",
            ],
            [
                "Проверить реальное поведение аналитика",
                "Explore the analyst's actual behaviour",
                "Аналитиктің нақты әрекеттерін тексеру",
            ],
        ),
        "dreams" => (
            [
                "Клиент описывает сон: один человек соединяет голос брата и внешность учителя. Сам сновидец связывает голос с семейным спором, а одежду — со школьным экзаменом.",
                "The client describes a dream: one figure combines a brother's voice and a teacher's appearance. The dreamer associates the voice with a family argument and the clothes with a school exam.",
                "Клиент түсін сипаттайды: бір бейнеде ағасының дауысы мен мұғалімінің келбеті бірігеді. Түс көруші дауысты отбасылық даумен, киімді мектеп емтиханымен байланыстырады.",
            ],
            [
                "Возможное сгущение связывает ожидание оценки с разными отношениями; нужны личные ассоциации.",
                "Possible condensation connects expectations of evaluation across relationships; personal associations are needed.",
                "Ықтимал қоюлану бағалау күтімін әртүрлі қатынастармен байланыстырады; жеке ассоциациялар қажет.",
            ],
            [
                "Связывает голос с братом, а одежду с учителем",
                "Connects the voice to a brother and the clothes to a teacher",
                "Дауысты ағасымен, киімді мұғалімімен байланыстырады",
            ],
            [
                "Учитывать недавние впечатления",
                "Consider recent experiences",
                "Жуырдағы әсерлерді ескеру",
            ],
        ),
        "repression" | "defenses" | "unconscious" => (
            [
                "Клиент меняет тему при обсуждении семейного несогласия и отмечает тревогу. Детали этого события помнит хуже, чем обычные события той же недели.",
                "The client changes the subject around a family disagreement and describes anxiety. They recall fewer details than for ordinary events from the same week.",
                "Клиент отбасылық келіспеушілікті талқылағанда тақырыпты ауыстырып, мазасызданады. Сол оқиғаны сол аптадағы басқа оқиғалардан нашар еске түсіреді.",
            ],
            [
                "Желание выразить несогласие сталкивается со страхом утраты близости; гипотеза вытеснения требует проверки.",
                "A wish to disagree conflicts with fear of losing closeness; a repression hypothesis requires further exploration.",
                "Келіспеушілікті білдіру тілегі жақындықты жоғалту қорқынышымен қайшы келеді; ығыстыру болжамын тексеру қажет.",
            ],
            [
                "Меняет тему и отмечает тревогу",
                "Changes the subject and describes anxiety",
                "Тақырыпты ауыстырып, мазасызданатынын айтады",
            ],
            [
                "Обычное забывание и недоверие",
                "Ordinary forgetting and lack of trust",
                "Қалыпты ұмыту және сенімсіздік",
            ],
        ),
        "free-association" | "interpretation" => (
            [
                "Клиент начинает с опоздания, затем вспоминает школьный экзамен и ожидание неодобрения. Когда аналитик предлагает говорить о возникающих мыслях без отбора, клиент сам замечает связь с недавним разговором дома.",
                "The client starts with being late, then recalls a school exam and anticipated disapproval. Invited to share thoughts without selecting them, the client notices a connection to a recent conversation at home.",
                "Клиент кешігуден бастап, мектеп емтиханы мен мақұлдамау күтімін еске алады. Ойларын іріктемей айту ұсынылғанда, үйдегі жуырдағы әңгімемен байланысты өзі байқайды.",
            ],
            [
                "Предполагаемая связь оценки и тревоги исследуется через свободные ассоциации.",
                "A proposed connection between evaluation and anxiety is explored through free association.",
                "Бағалау мен мазасыздықтың болжамды байланысы еркін ассоциациялар арқылы зерттеледі.",
            ],
            [
                "Сам связывает экзамен с недавним разговором",
                "Personally connects the exam to a recent conversation",
                "Емтиханды жуырдағы әңгімемен өзі байланыстырады",
            ],
            [
                "Не приписывать смысл без ассоциаций клиента",
                "Avoid assigning meaning without the client's associations",
                "Клиент ассоциацияларынсыз мағына бермеу",
            ],
        ),
        _ => (
            [
                "Клиент хочет самостоятельно выбрать профессию, но считает это недопустимым и называет себя плохим ребёнком. Семья не высказывала прямого запрета. Откладывание выбора повторяется в других решениях.",
                "The client wants to choose a career independently but considers this unacceptable and calls themselves a bad child. The family has not explicitly forbidden it. Postponement also recurs in other decisions.",
                "Клиент мамандығын өзі таңдағысы келеді, бірақ мұны жол берілмейтін нәрсе деп санап, өзін жаман баламын дейді. Отбасы тікелей тыйым салмаған. Кейінге қалдыру басқа шешімдерде де қайталанады.",
            ],
            [
                "Желание самостоятельности сталкивается с внутренним запретом и виной. Можно обсудить Я, Оно и Сверх-Я; гипотезы развития требуют дополнительной истории.",
                "A wish for autonomy conflicts with internal prohibition and guilt. Discuss ego, id and superego; developmental accounts require further history.",
                "Дербестік тілегі ішкі тыйым және кінәмен қайшы келеді. Мен, Ол және Жоғарғы Менді талқылауға болады; даму болжамы қосымша тарихты қажет етеді.",
            ],
            [
                "Считает самостоятельный выбор недопустимым без прямого запрета",
                "Considers independent choice unacceptable without an explicit prohibition",
                "Тікелей тыйым болмаса да, дербес таңдауды жол берілмейді деп санайды",
            ],
            [
                "Уточнить реальные семейные обстоятельства",
                "Explore actual family circumstances",
                "Отбасының нақты жағдайын анықтау",
            ],
        ),
    };
    let intro = [
        "Вымышленный учебный случай",
        "Fictional learning case",
        "Ойдан шығарылған оқу кейсі",
    ][lang];
    let nuance = if difficulty == "advanced" {
        [
            "Также сообщает о нагрузке и недосыпе; сопоставьте это с психоаналитической гипотезой.",
            "They also report workload and poor sleep; compare these with the psychoanalytic hypothesis.",
            "Жұмыс жүктемесі мен ұйқы аздығын да айтады; мұны психоаналитикалық болжаммен салыстырыңыз.",
        ][lang]
    } else {
        ""
    };
    Ok(GeneratedCase {
        title: format!("{topic} · {age} · {}", seed % 10000),
        difficulty: difficulty.into(),
        patient_age: age,
        patient_gender: ["не указан", "not specified", "көрсетілмеген"][lang].into(),
        patient_occupation: ["специалист", "professional", "маман"][lang].into(),
        presenting_problem: format!("{intro}: {setting}. {} {nuance}", story[lang]),
        background: format!("{intro}: {setting}. {}", story[lang]),
        hidden_conflict: conflict[lang].into(),
        patient_behavior_rules: vec![
            [
                "Отвечать через конкретные примеры",
                "Respond through concrete examples",
                "Нақты мысалдар арқылы жауап беру",
            ][lang]
                .into(),
        ],
        forbidden_revelations: vec![
            [
                "Не раскрывать интерпретацию напрямую",
                "Do not reveal the interpretation directly",
                "Түсіндірмені тікелей ашпау",
            ][lang]
                .into(),
        ],
        evidence: vec![evidence[lang].into()],
        possible_interpretations: vec![conflict[lang].into(), alternative[lang].into()],
    })
}
