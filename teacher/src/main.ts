import { Html5Qrcode } from "html5-qrcode";
import "./style.css";

type StudentRecord = {
  name: string;
  points: number;
  date: string;
};

type Student = {
  name: string;
  records: StudentRecord[];
};

type Group = {
  name: string;
  students: Student[];
};

const dateOffset = (daysAgo: number): string => {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return date.toISOString().slice(0, 10);
};

// Демонстрационные данные. Позже заменим их реальным журналом.
const groups: Group[] = [
  {
    name: "ИСП-21",
    students: [
      {
        name: "Иванов Иван Иванович",
        records: [
          { name: "Иванов Иван Иванович", points: 5, date: dateOffset(0) },
          { name: "Иванов Иван Иванович", points: 3, date: dateOffset(2) },
        ],
      },
      {
        name: "Петров Пётр Петрович",
        records: [
          { name: "Петров Пётр Петрович", points: 4, date: dateOffset(0) },
        ],
      },
      {
        name: "Сидорова Анна Сергеевна",
        records: [
          { name: "Сидорова Анна Сергеевна", points: 7, date: dateOffset(5) },
        ],
      },
    ],
  },
  {
    name: "ИСП-22",
    students: [
      {
        name: "Смирнов Алексей Олегович",
        records: [
          { name: "Смирнов Алексей Олегович", points: 6, date: dateOffset(1) },
        ],
      },
      {
        name: "Кузнецова Мария Игоревна",
        records: [
          { name: "Кузнецова Мария Игоревна", points: 2, date: dateOffset(0) },
          { name: "Кузнецова Мария Игоревна", points: 3, date: dateOffset(8) },
        ],
      },
    ],
  },
];

const periodFilter = document.querySelector<HTMLSelectElement>("#period-filter")!;
const groupFilter = document.querySelector<HTMLSelectElement>("#group-filter")!;
const dateField = document.querySelector<HTMLLabelElement>("#date-field")!;
const dateFilter = document.querySelector<HTMLInputElement>("#date-filter")!;
const rangeFields = document.querySelector<HTMLDivElement>("#range-fields")!;
const dateFrom = document.querySelector<HTMLInputElement>("#date-from")!;
const dateTo = document.querySelector<HTMLInputElement>("#date-to")!;
const groupsList = document.querySelector<HTMLDivElement>("#groups-list")!;
const summary = document.querySelector<HTMLParagraphElement>("#journal-summary")!;
const toggleGroupsButton = document.querySelector<HTMLButtonElement>("#toggle-groups")!;

const scannerOverlay = document.querySelector<HTMLElement>("#scanner-overlay")!;
const openScannerButton = document.querySelector<HTMLButtonElement>("#open-scanner")!;
const closeScannerButton = document.querySelector<HTMLButtonElement>("#close-scanner")!;
const scanResultText = document.querySelector<HTMLParagraphElement>("#scan-result-text")!;
const scannerStatus = document.querySelector<HTMLParagraphElement>("#scanner-status")!;

let scanner: Html5Qrcode | null = null;
let scannerRunning = false;
let lastDecodedText = "";
let lastDecodedAt = 0;

const localDateString = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const getPeriodRange = (): { from: string | null; to: string | null } => {
  const today = new Date();
  const todayString = localDateString(today);

  switch (periodFilter.value) {
    case "today":
      return { from: todayString, to: todayString };

    case "week": {
      const monday = new Date(today);
      const day = monday.getDay() || 7;
      monday.setDate(monday.getDate() - day + 1);
      return { from: localDateString(monday), to: todayString };
    }

    case "date":
      return { from: dateFilter.value || todayString, to: dateFilter.value || todayString };

    case "range":
      return {
        from: dateFrom.value || null,
        to: dateTo.value || null,
      };

    case "all":
    default:
      return { from: null, to: null };
  }
};

const getFilteredGroups = (): Group[] => {
  const { from, to } = getPeriodRange();

  return groups
    .filter((group) => groupFilter.value === "all" || group.name === groupFilter.value)
    .map((group) => ({
      ...group,
      students: group.students
        .map((student) => ({
          ...student,
          records: student.records.filter((record) => {
            if (from && record.date < from) return false;
            if (to && record.date > to) return false;
            return true;
          }),
        }))
        .filter((student) => student.records.length > 0),
    }))
    .filter((group) => group.students.length > 0);
};

const renderJournal = (): void => {
  const filteredGroups = getFilteredGroups();

  const studentCount = filteredGroups.reduce(
    (total, group) => total + group.students.length,
    0,
  );

  const recordCount = filteredGroups.reduce(
    (total, group) =>
      total + group.students.reduce(
        (studentTotal, student) => studentTotal + student.records.length,
        0,
      ),
    0,
  );

  summary.textContent =
    `${filteredGroups.length} групп · ${studentCount} студентов · ${recordCount} записей`;

  groupsList.replaceChildren();

  if (filteredGroups.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "За выбранный период записей нет.";
    groupsList.append(empty);
    return;
  }

  for (const group of filteredGroups) {
    const details = document.createElement("details");
    details.className = "group-card";

    const heading = document.createElement("summary");

    const groupName = document.createElement("span");
    groupName.className = "group-name";
    groupName.textContent = group.name;

    const count = document.createElement("span");
    count.className = "group-count";
    count.textContent = `${group.students.length} студентов`;

    heading.append(groupName, count);
    details.append(heading);

    for (const student of group.students) {
      const row = document.createElement("div");
      row.className = "student-row";

      const name = document.createElement("span");
      name.textContent = student.name;

      const score = document.createElement("span");
      score.className = "student-score";

      const totalPoints = student.records.reduce(
        (total, record) => total + record.points,
        0,
      );

      score.textContent = `${totalPoints} баллов`;

      row.append(name, score);
      details.append(row);
    }

    groupsList.append(details);
  }
};

const updatePeriodControls = (): void => {
  dateField.hidden = periodFilter.value !== "date";
  rangeFields.hidden = periodFilter.value !== "range";
  renderJournal();
};

const populateGroupFilter = (): void => {
  for (const group of groups) {
    const option = document.createElement("option");
    option.value = group.name;
    option.textContent = group.name;
    groupFilter.append(option);
  }
};

const stopScanner = async (): Promise<void> => {
  if (!scanner || !scannerRunning) return;

  try {
    await scanner.stop();
    scanner.clear();
  } catch (error) {
    console.error("Не удалось остановить сканер:", error);
  } finally {
    scannerRunning = false;
    scanner = null;
  }
};

const closeScanner = async (): Promise<void> => {
  await stopScanner();
  scannerOverlay.hidden = true;
  scannerOverlay.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
};

const openScanner = async (): Promise<void> => {
  scannerOverlay.hidden = false;
  scannerOverlay.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";

  scanResultText.textContent = "Ожидание QR-кода…";
  scannerStatus.textContent = "Запрашиваем доступ к камере…";

  scanner = new Html5Qrcode("qr-reader");

  try {
    await scanner.start(
      { facingMode: "environment" },
      {
        fps: 10,
        qrbox: { width: 250, height: 250 },
      },
      (decodedText) => {
        const now = Date.now();

        // Не повторяем один и тот же результат десятки раз за секунду.
        if (decodedText === lastDecodedText && now - lastDecodedAt < 3000) {
          return;
        }

        lastDecodedText = decodedText;
        lastDecodedAt = now;

        scanResultText.textContent = decodedText;
        scannerStatus.textContent =
          "QR-код считан. Сканер остаётся активным.";
      },
      () => {
        // Не показываем ошибку каждого кадра без QR-кода.
      },
    );

    scannerRunning = true;
    scannerStatus.textContent = "Камера активна. Наведите её на QR-код.";
  } catch (error) {
    console.error("Не удалось запустить камеру:", error);
    scannerStatus.textContent =
      "Не удалось открыть камеру. Проверьте разрешение браузера и подключение по HTTPS.";
  }
};

periodFilter.addEventListener("change", updatePeriodControls);
groupFilter.addEventListener("change", renderJournal);
dateFilter.addEventListener("change", renderJournal);
dateFrom.addEventListener("change", renderJournal);
dateTo.addEventListener("change", renderJournal);

toggleGroupsButton.addEventListener("click", () => {
  const cards = groupsList.querySelectorAll<HTMLDetailsElement>(".group-card");
  const shouldOpen = [...cards].some((card) => !card.open);

  cards.forEach((card) => {
    card.open = shouldOpen;
  });

  toggleGroupsButton.textContent = shouldOpen ? "Свернуть все" : "Развернуть все";
});

openScannerButton.addEventListener("click", openScanner);
closeScannerButton.addEventListener("click", closeScanner);

populateGroupFilter();
updatePeriodControls();