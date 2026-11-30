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

const DB_NAME = "pointer-journal";
const DB_VERSION = 1;
const STORE_NAME = "journal";
const JOURNAL_KEY = "groups";

const localDateString = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const openDatabase = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;

      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const readGroups = async (): Promise<Group[]> => {
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(JOURNAL_KEY);

    request.onsuccess = () => {
      resolve((request.result as Group[] | undefined) ?? []);
    };

    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => reject(transaction.error);
  });
};

const saveGroups = async (groups: Group[]): Promise<void> => {
  const database = await openDatabase();

  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");

    transaction.objectStore(STORE_NAME).put(groups, JOURNAL_KEY);

    transaction.oncomplete = () => {
      database.close();
      resolve();
    };

    transaction.onerror = () => {
      database.close();
      reject(transaction.error);
    };

    transaction.onabort = () => {
      database.close();
      reject(transaction.error);
    };
  });
};

const periodFilter =
  document.querySelector<HTMLSelectElement>("#period-filter")!;

const groupSearch =
  document.querySelector<HTMLInputElement>("#group-search")!;

const dateField =
  document.querySelector<HTMLLabelElement>("#date-field")!;

const dateFilter =
  document.querySelector<HTMLInputElement>("#date-filter")!;

const rangeFields =
  document.querySelector<HTMLDivElement>("#range-fields")!;

const dateFrom =
  document.querySelector<HTMLInputElement>("#date-from")!;

const dateTo =
  document.querySelector<HTMLInputElement>("#date-to")!;

const groupsList =
  document.querySelector<HTMLDivElement>("#groups-list")!;

const summary =
  document.querySelector<HTMLParagraphElement>("#journal-summary")!;

const toggleGroupsButton =
  document.querySelector<HTMLButtonElement>("#toggle-groups")!;

const scannerOverlay =
  document.querySelector<HTMLElement>("#scanner-overlay")!;

const openScannerButton =
  document.querySelector<HTMLButtonElement>("#open-scanner")!;

const closeScannerButton =
  document.querySelector<HTMLButtonElement>("#close-scanner")!;

const scanResultText =
  document.querySelector<HTMLParagraphElement>("#scan-result-text")!;

const scannerStatus =
  document.querySelector<HTMLParagraphElement>("#scanner-status")!;

let groups: Group[] = [];
let scanner: Html5Qrcode | null = null;
let scannerRunning = false;
let lastDecodedText = "";
let lastDecodedAt = 0;
let pendingScan = false;

const getPeriodRange = (): { from: string | null; to: string | null } => {
  const todayString = localDateString(new Date());

  switch (periodFilter.value) {
    case "today":
      return { from: todayString, to: todayString };

    case "week": {
      const monday = new Date();
      const day = monday.getDay() || 7;

      monday.setDate(monday.getDate() - day + 1);

      return {
        from: localDateString(monday),
        to: todayString,
      };
    }

    case "date": {
      const selectedDate = dateFilter.value || todayString;

      return {
        from: selectedDate,
        to: selectedDate,
      };
    }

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

  const keywords = groupSearch.value
    .trim()
    .toLocaleLowerCase("ru-RU")
    .split(/\s+/)
    .filter(Boolean);

  return groups
    .filter((group) => {
      const groupName = group.name.toLocaleLowerCase("ru-RU");

      return keywords.every((keyword) => groupName.includes(keyword));
    })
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
      total +
      group.students.reduce(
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
        name.className = "student-name";
        name.textContent = student.name;

        const totalPoints = student.records.reduce(
            (total, record) => total + record.points,
            0,
        );

        const score = document.createElement("span");
        score.className = "student-score";
        score.textContent = `${totalPoints} баллов`;

        row.append(name, score);
        details.append(row);

        const recordsList = document.createElement("div");
        recordsList.className = "student-records";

        for (const record of student.records) {
            const recordRow = document.createElement("div");
            recordRow.className = "record-row";

            const recordInfo = document.createElement("span");
            recordInfo.className = "record-info";
            recordInfo.textContent =
            `${record.date} · ${record.points} балл.`;

            const menuWrapper = document.createElement("div");
            menuWrapper.className = "record-menu";

            const menuButton = document.createElement("button");
            menuButton.type = "button";
            menuButton.className = "record-menu-button";
            menuButton.textContent = "⋯";
            menuButton.setAttribute("aria-label", `Действия для записи от ${record.date}`);
            menuButton.setAttribute("aria-haspopup", "true");
            menuButton.setAttribute("aria-expanded", "false");

            const menu = document.createElement("div");
            menu.className = "record-menu-popup";
            menu.hidden = true;

            const editButton = document.createElement("button");
            editButton.type = "button";
            editButton.textContent = "Изменить баллы";

            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.className = "record-delete-button";
            deleteButton.textContent = "Удалить запись";

            editButton.addEventListener("click", async () => {
            menu.hidden = true;
            menuButton.setAttribute("aria-expanded", "false");

            const value = window.prompt(
                `Новое количество баллов для записи от ${record.date}:`,
                String(record.points),
            );

            if (value === null) return;

            const newPoints = Number(value.trim());

            if (value.trim() === "" || !Number.isInteger(newPoints) || newPoints < 0) {
                alert("Введите целое число от 0 и выше.");
                return;
            }

            await updateRecordPoints(group.name, student.name, record, newPoints);
            });

            deleteButton.addEventListener("click", async () => {
            menu.hidden = true;
            menuButton.setAttribute("aria-expanded", "false");
            await deleteScanRecord(group.name, student.name, record);
            });

            menu.append(editButton, deleteButton);
            menuWrapper.append(menuButton, menu);
            recordRow.append(recordInfo, menuWrapper);
            recordsList.append(recordRow);

            menuButton.addEventListener("click", (event) => {
            event.stopPropagation();

            const shouldOpen = menu.hidden;

            groupsList.querySelectorAll<HTMLElement>(".record-menu-popup").forEach((item) => {
                item.hidden = true;
            });

            groupsList.querySelectorAll<HTMLButtonElement>(".record-menu-button").forEach((item) => {
                item.setAttribute("aria-expanded", "false");
            });

            menu.hidden = !shouldOpen;
            menuButton.setAttribute("aria-expanded", String(shouldOpen));
            });
        }

        details.append(recordsList);
    }

    groupsList.append(details);
  }
};

const updatePeriodControls = (): void => {
  dateField.hidden = periodFilter.value !== "date";
  rangeFields.hidden = periodFilter.value !== "range";

  renderJournal();
};

const addScanRecord = async (decodedText: string): Promise<void> => {
  const parts = decodedText.split("|");

  if (parts.length !== 2) {
    scanResultText.textContent = decodedText;
    scannerStatus.textContent =
      "Неверный формат QR-кода. Ожидается: Фамилия Имя|Группа";
    return;
  }

  const studentName = parts[0].trim();
  const groupName = parts[1].trim();

  if (!studentName || !groupName) {
    scanResultText.textContent = decodedText;
    scannerStatus.textContent =
      "В QR-коде не указано имя студента или название группы.";
    return;
  }

  const normalizedStudentName = studentName.toLocaleLowerCase("ru-RU");
  const normalizedGroupName = groupName.toLocaleLowerCase("ru-RU");

  let group = groups.find(
    (item) =>
      item.name.toLocaleLowerCase("ru-RU") === normalizedGroupName,
  );

  if (!group) {
    group = {
      name: groupName,
      students: [],
    };

    groups.push(group);
  }

  let student = group.students.find(
    (item) =>
      item.name.toLocaleLowerCase("ru-RU") === normalizedStudentName,
  );

  if (!student) {
    student = {
      name: studentName,
      records: [],
    };

    group.students.push(student);
  }

  student.records.push({
    name: studentName,
    points: 1,
    date: localDateString(new Date()),
  });

  try {
    await saveGroups(groups);

    scanResultText.textContent = `${studentName} · ${groupName}`;
    scannerStatus.textContent = "Скан принят. Начислен 1 балл.";

    renderJournal();
  } catch (error) {
    console.error("Не удалось сохранить запись:", error);

    // Откатываем изменение в памяти, если IndexedDB не смогла сохранить данные.
    student.records.pop();

    if (student.records.length === 0) {
      group.students = group.students.filter((item) => item !== student);
    }

    if (group.students.length === 0) {
      groups = groups.filter((item) => item !== group);
    }

    scanResultText.textContent = decodedText;
    scannerStatus.textContent =
      "Не удалось сохранить запись в браузере. Балл не начислен.";

    renderJournal();
  }
};

const updateRecordPoints = async (
  groupName: string,
  studentName: string,
  record: StudentRecord,
  newPoints: number,
): Promise<void> => {
  if (!Number.isInteger(newPoints) || newPoints < 0) {
    alert("Количество баллов должно быть целым числом не меньше нуля.");
    return;
  }

  const group = groups.find((item) => item.name === groupName);
  const student = group?.students.find((item) => item.name === studentName);
  const recordIndex = student?.records.indexOf(record) ?? -1;

  if (!student || recordIndex === -1) return;

  const oldPoints = record.points;
  record.points = newPoints;

  try {
    await saveGroups(groups);
    renderJournal();
  } catch (error) {
    console.error("Не удалось изменить запись:", error);
    record.points = oldPoints;
    alert("Не удалось сохранить изменения. Баллы не изменены.");
    renderJournal();
  }
};

const deleteScanRecord = async (
  groupName: string,
  studentName: string,
  record: StudentRecord,
): Promise<void> => {
  const group = groups.find((item) => item.name === groupName);
  const student = group?.students.find((item) => item.name === studentName);
  const recordIndex = student?.records.indexOf(record) ?? -1;

  if (!group || !student || recordIndex === -1) return;

  const confirmed = window.confirm(
    `Удалить запись?\n\n${studentName}\nГруппа: ${groupName}\n` +
    `Начислено баллов: ${record.points}\nДата: ${record.date}`,
  );

  if (!confirmed) return;

  const [removedRecord] = student.records.splice(recordIndex, 1);
  const studentIndex = group.students.indexOf(student);
  const groupIndex = groups.indexOf(group);
  const removedStudent = student.records.length === 0;
  const removedGroup = group.students.length === 0;

  if (removedStudent) group.students.splice(studentIndex, 1);
  if (removedGroup) groups.splice(groupIndex, 1);

  try {
    await saveGroups(groups);
    renderJournal();
  } catch (error) {
    console.error("Не удалось удалить запись:", error);

    if (removedGroup) groups.splice(groupIndex, 0, group);
    if (removedStudent) group.students.splice(studentIndex, 0, student);

    student.records.splice(recordIndex, 0, removedRecord);

    alert("Не удалось сохранить изменения. Запись восстановлена.");
    renderJournal();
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

const confirmScan = (decodedText: string): void => {
  if (pendingScan || !scanner || !scannerRunning) return;

  const parts = decodedText.split("|");
  const studentName = parts[0]?.trim();
  const groupName = parts[1]?.trim();

  if (parts.length !== 2 || !studentName || !groupName) {
    scanResultText.textContent = decodedText;
    scannerStatus.textContent =
      "Неверный формат QR-кода. Ожидается: Фамилия Имя|Группа";
    return;
  }

  pendingScan = true;
  scanner.pause(true);

  const dialog = document.createElement("dialog");
  dialog.className = "scan-confirm-dialog";

  const title = document.createElement("h2");
  title.textContent = "Подтвердить сканирование";

  const student = document.createElement("p");
  student.textContent = studentName;

  const group = document.createElement("p");
  group.textContent = `Группа: ${groupName}`;

  const message = document.createElement("p");
  message.textContent = "Начислить студенту 1 балл?";

  const actions = document.createElement("div");
  actions.className = "scan-confirm-actions";

  const cancelButton = document.createElement("button");
  cancelButton.type = "button";
  cancelButton.textContent = "Отмена";

  const confirmButton = document.createElement("button");
  confirmButton.type = "button";
  confirmButton.textContent = "Подтвердить";

  actions.append(cancelButton, confirmButton);
  dialog.append(title, student, group, message, actions);
  document.body.append(dialog);

  const finish = (): void => {
    dialog.close();
    dialog.remove();

    pendingScan = false;

    if (scanner && scannerRunning) {
      scanner.resume();
    }
  };

  cancelButton.addEventListener("click", () => {
    scanResultText.textContent = "Сканирование отменено.";
    scannerStatus.textContent = "Камера активна. Наведите её на QR-код.";
    finish();
  });

  confirmButton.addEventListener("click", async () => {
    confirmButton.disabled = true;
    cancelButton.disabled = true;
    confirmButton.textContent = "Сохраняем…";

    try {
      await addScanRecord(decodedText);
    } finally {
      finish();
    }
  });

  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    cancelButton.click();
  });

  dialog.showModal();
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

        if (decodedText === lastDecodedText && now - lastDecodedAt < 3000) {
          return;
        }

        lastDecodedText = decodedText;
        lastDecodedAt = now;

        confirmScan(decodedText);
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
groupSearch.addEventListener("input", renderJournal);
dateFilter.addEventListener("change", renderJournal);
dateFrom.addEventListener("change", renderJournal);
dateTo.addEventListener("change", renderJournal);

toggleGroupsButton.addEventListener("click", () => {
  const cards =
    groupsList.querySelectorAll<HTMLDetailsElement>(".group-card");

  const shouldOpen = [...cards].some((card) => !card.open);

  cards.forEach((card) => {
    card.open = shouldOpen;
  });

  toggleGroupsButton.textContent = shouldOpen
    ? "Свернуть все"
    : "Развернуть все";
});

openScannerButton.addEventListener("click", openScanner);
closeScannerButton.addEventListener("click", closeScanner);

const initializeJournal = async (): Promise<void> => {
  try {
    groups = await readGroups();
    updatePeriodControls();
  } catch (error) {
    console.error("Не удалось загрузить журнал из IndexedDB:", error);

    summary.textContent = "Не удалось загрузить журнал из браузера.";
    groupsList.replaceChildren();
  }
};

void initializeJournal();