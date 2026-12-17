const concepts = [
  { name: "Бессознательное", description: "Часть психики, содержимое которой недоступно прямому осознанию, но влияет на поведение.", category: "structure" },
  { name: "Id (Оно)", description: "Инстинктивная часть личности, действующая по принципу удовольствия.", category: "structure" },
  { name: "Ego (Я)", description: "Часть личности, опосредующая между Id, Super-Ego и реальностью.", category: "structure" },
  { name: "Super-Ego (Сверх-Я)", description: "Часть личности, отвечающая за моральные нормы и идеалы.", category: "structure" },
  { name: "Вытеснение", description: "Защитный механизм, при котором неприемлемые мысли/желания вытесняются из сознания.", category: "defense_mechanism" },
  { name: "Защитные механизмы", description: "Бессознательные стратегии психики для снижения тревоги.", category: "defense_mechanism" },
  { name: "Бессознательный конфликт", description: "Столкновение противоречивых желаний/импульсов вне осознания человека.", category: "process" },
  { name: "Сновидения", description: "По Фрейду — 'королевская дорога' к бессознательному, содержат скрытое и явное содержание.", category: "process" },
  { name: "Свободные ассоциации", description: "Метод, при котором пациент говорит всё, что приходит в голову, без цензуры.", category: "method" },
  { name: "Перенос (трансфер)", description: "Пациент переносит чувства/паттерны из прошлых отношений на терапевта.", category: "process" },
  { name: "Психосексуальное развитие", description: "Стадии развития личности (оральная, анальная, фаллическая и т.д.) по Фрейду.", category: "development" },
  { name: "Психоаналитическая интерпретация", description: "Процесс раскрытия скрытого смысла симптомов, слов, поведения пациента.", category: "method" },
];

async function main() {
  process.env.DATABASE_URL = process.env.SQLITE_DATABASE_URL?.trim() || "file:./dev.db";
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  try {
    for (const concept of concepts) {
      await prisma.concept.upsert({
        where: { name: concept.name },
        update: {},
        create: concept,
      });
    }
    console.log(`Загружено концептов: ${concepts.length}`);
  } finally {
    await prisma.$disconnect();
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });