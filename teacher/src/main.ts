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

const createMenu = (
  label: string,
  actions: Array<{ text: string; className?: string; onClick: () => void }>,
): HTMLDivElement => {
  const wrapper = document.createElement("div");
  wrapper.className = "record-menu";

  const menuButton = document.createElement("button");
  menuButton.type = "button";
  menuButton.className = "record-menu-button";
  menuButton.textContent = "⋯";
  menuButton.setAttribute("aria-label", label);
  menuButton.setAttribute("aria-haspopup", "true");
  menuButton.setAttribute("aria-expanded", "false");

  const menu = document.createElement("div");
  menu.className = "record-menu-popup";
  menu.hidden = true;

  const closeMenu = (): void => {
    menu.hidden = true;
    menuButton.setAttribute("aria-expanded", "false");
  };

  const positionMenu = (): void => {
    const buttonRect = menuButton.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const margin = 8;
    const gap = 6;

    // Выравниваем правый край меню по кнопке, но не выпускаем меню за экран.
    const maxLeft = window.innerWidth - menuRect.width - margin;
    const left = Math.max(
      margin,
      Math.min(buttonRect.right - menuRect.width, maxLeft),
    );

    // Сначала пробуем открыть меню под кнопкой, затем над ней.
    const spaceBelow = window.innerHeight - buttonRect.bottom - margin;
    const spaceAbove = buttonRect.top - margin;

    let top: number;

    if (menuRect.height <= spaceBelow || spaceBelow >= spaceAbove) {
      top = buttonRect.bottom + gap;
    } else {
      top = buttonRect.top - menuRect.height - gap;
    }

    const maxTop = window.innerHeight - menuRect.height - margin;
    top = Math.max(margin, Math.min(top, maxTop));

    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  };

  for (const action of actions) {
    const actionButton = document.createElement("button");
    actionButton.type = "button";
    actionButton.textContent = action.text;

    if (action.className) {
      actionButton.className = action.className;
    }

    actionButton.addEventListener("click", (event) => {
      event.stopPropagation();
      closeMenu();
      action.onClick();
    });

    menu.append(actionButton);
  }

  menuButton.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();

    const shouldOpen = menu.hidden;

    // Закрываем остальные меню.
    groupsList.querySelectorAll<HTMLElement>(".record-menu-popup").forEach((item) => {
      item.hidden = true;
    });

    groupsList.querySelectorAll<HTMLButtonElement>(".record-menu-button").forEach((item) => {
      item.setAttribute("aria-expanded", "false");
    });

    if (!shouldOpen) {
      closeMenu();
      return;
    }

    menu.hidden = false;
    menuButton.setAttribute("aria-expanded", "true");
    positionMenu();
  });

  wrapper.append(menuButton, menu);
  return wrapper;
};

// Закрываем меню при нажатии вне него.
document.addEventListener("pointerdown", (event) => {
  const target = event.target;

  if (!(target instanceof Element)) return;
  if (target.closest(".record-menu")) return;

  groupsList.querySelectorAll<HTMLElement>(".record-menu-popup").forEach((menu) => {
    menu.hidden = true;
  });

  groupsList.querySelectorAll<HTMLButtonElement>(".record-menu-button").forEach((button) => {
    button.setAttribute("aria-expanded", "false");
  });
});

// Пересчитываем положение открытого меню при изменении размера окна.
window.addEventListener("resize", () => {
  groupsList.querySelectorAll<HTMLElement>(".record-menu-popup:not([hidden])").forEach((menu) => {
    const wrapper = menu.closest<HTMLElement>(".record-menu");
    const button = wrapper?.querySelector<HTMLButtonElement>(".record-menu-button");

    if (!button) return;

    const buttonRect = button.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const margin = 8;

    const maxLeft = window.innerWidth - menuRect.width - margin;
    const left = Math.max(
      margin,
      Math.min(buttonRect.right - menuRect.width, maxLeft),
    );

    const spaceBelow = window.innerHeight - buttonRect.bottom - margin;
    const spaceAbove = buttonRect.top - margin;

    let top =
      menuRect.height <= spaceBelow || spaceBelow >= spaceAbove
        ? buttonRect.bottom + 6
        : buttonRect.top - menuRect.height - 6;

    top = Math.max(margin, Math.min(top, window.innerHeight - menuRect.height - margin));

    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
  });
});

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

  for (const filteredGroup of filteredGroups) {
    const group = groups.find((item) => item.name === filteredGroup.name);
    if (!group) continue;

    const details = document.createElement("details");
    details.className = "group-card";

    const heading = document.createElement("summary");
    const groupName = document.createElement("span");
    groupName.className = "group-name";
    groupName.textContent = group.name;

    const count = document.createElement("span");
    count.className = "group-count";
    count.textContent = `${filteredGroup.students.length} студентов`;

    const groupMenu = createMenu(`Действия для группы ${group.name}`, [
      {
        text: "Удалить группу",
        className: "record-delete-button",
        onClick: () => void deleteGroup(group.name),
      },
    ]);
    groupMenu.classList.add("group-menu");

    heading.append(groupName, count, groupMenu);
    details.append(heading);

    for (const filteredStudent of filteredGroup.students) {
      const student = group.students.find((item) => item.name === filteredStudent.name);
      if (!student) continue;

      const row = document.createElement("div");
      row.className = "student-row";

      const name = document.createElement("span");
      name.className = "student-name";
      name.textContent = student.name;

      const totalPoints = filteredStudent.records.reduce(
        (total, record) => total + record.points,
        0,
      );

      const score = document.createElement("span");
      score.className = "student-score";
      score.textContent = `${totalPoints} баллов`;

      const studentMenu = createMenu(`Действия для студента ${student.name}`, [
        {
          text: "Поменять баллы сегодня",
          onClick: () => void changeStudentPoints(group.name, student.name, "today"),
        },
        {
          text: "Поменять баллы вообще",
          onClick: () => void changeStudentPoints(group.name, student.name, "all"),
        },
        {
          text: "Удалить студента",
          className: "record-delete-button",
          onClick: () => void deleteStudent(group.name, student.name),
        },
      ]);
      studentMenu.classList.add("student-menu");

      row.append(name, score, studentMenu);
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

  const today = localDateString(new Date());
  student.records.push({
    name: studentName,
    points: 1,
    date: today,
  });

  try {
    await saveGroups(groups);

    const todayPoints = student.records
      .filter((record) => record.date === today)
      .reduce((total, record) => total + record.points, 0);

    scanResultText.textContent = `${studentName} · ${groupName}`;
    scannerStatus.textContent = `Скан принят. Начислен 1 балл. Баллов сегодня: ${todayPoints}.`;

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

type DialogOptions = {
  title: string;
  message: string;
  confirmText?: string;
  input?: { label: string; value?: string; inputMode?: "numeric" | "text" };
  cancel?: boolean;
};

const showDialog = (options: DialogOptions): Promise<string | null> =>
  new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "custom-dialog";
    dialog.setAttribute("aria-labelledby", "dialog-title");

    const form = document.createElement("form");
    const title = document.createElement("h2");
    title.id = "dialog-title";
    title.textContent = options.title;

    const message = document.createElement("p");
    message.textContent = options.message;
    form.append(title, message);

    let input: HTMLInputElement | undefined;
    if (options.input) {
      const label = document.createElement("label");
      label.className = "dialog-field";
      label.textContent = options.input.label;
      input = document.createElement("input");
      input.type = "text";
      input.inputMode = options.input.inputMode ?? "text";
      input.value = options.input.value ?? "";
      input.autocomplete = "off";
      label.append(input);
      form.append(label);
    }

    const actions = document.createElement("div");
    actions.className = "dialog-actions";
    if (options.cancel !== false) {
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.textContent = "Отмена";
      cancel.addEventListener("click", () => dialog.close());
      actions.append(cancel);
    }

    const confirm = document.createElement("button");
    confirm.type = "submit";
    confirm.className = "dialog-confirm";
    confirm.textContent = options.confirmText ?? "Продолжить";
    actions.append(confirm);
    form.append(actions);
    dialog.append(form);
    document.body.append(dialog);

    let result: string | null = null;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      result = input?.value ?? "confirmed";
      dialog.close();
    });
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(result);
    });
    dialog.showModal();
    (input ?? confirm).focus();
    input?.select();
  });

const showMessage = async (message: string): Promise<void> => {
  await showDialog({ title: "Внимание", message, confirmText: "Понятно", cancel: false });
};

type PointsScope = "today" | "all";

const changeStudentPoints = async (
  groupName: string,
  studentName: string,
  scope: PointsScope,
): Promise<void> => {
  const group = groups.find((item) => item.name === groupName);
  const student = group?.students.find((item) => item.name === studentName);
  if (!student) return;

  const today = localDateString(new Date());
  const records = scope === "today"
    ? student.records.filter((record) => record.date === today)
    : student.records;
  const currentPoints = records.reduce((total, record) => total + record.points, 0);
  const scopeLabel = scope === "today" ? "сегодня" : "за всё время";
  const value = await showDialog({
    title: "Изменить баллы",
    message: `Новое количество баллов ${scopeLabel} для ${studentName}.`,
    input: { label: "Количество баллов", value: String(currentPoints), inputMode: "numeric" },
    confirmText: "Сохранить",
  });

  if (value === null) return;
  const newPoints = Number(value.trim());
  if (value.trim() === "" || !Number.isSafeInteger(newPoints) || newPoints < 0) {
    await showMessage("Введите целое число от 0 и выше.");
    return;
  }

  if (records.length === 0) {
    if (newPoints === 0) return;
    student.records.push({ name: studentName, points: newPoints, date: today });
  } else {
    let remaining = newPoints;
    for (const record of records) {
      const updatedPoints = Math.min(record.points, remaining);
      record.points = updatedPoints;
      remaining -= updatedPoints;
    }
    if (remaining > 0) {
      records[0].points += remaining;
    }
  }

  try {
    await saveGroups(groups);
    renderJournal();
  } catch (error) {
    console.error("Не удалось изменить баллы студента:", error);
    await showMessage("Не удалось сохранить изменения. Баллы не изменены.");
    groups = await readGroups();
    renderJournal();
  }
};

const deleteStudent = async (groupName: string, studentName: string): Promise<void> => {
  const groupIndex = groups.findIndex((item) => item.name === groupName);
  const group = groups[groupIndex];
  if (!group) return;

  const studentIndex = group.students.findIndex((item) => item.name === studentName);
  const student = group.students[studentIndex];
  if (!student) return;

  const typedName = await showDialog({
    title: "Удалить студента",
    message: `Введите имя точно так, как оно указано в журнале: ${studentName}`,
    input: { label: "Имя студента" },
  });
  if (typedName === null || typedName.trim() !== studentName) {
    if (typedName !== null) await showMessage("Имя не совпадает. Студент не удалён.");
    return;
  }

  if (await showDialog({
    title: "Подтвердите удаление",
    message: `Удалить студента «${studentName}» из группы «${groupName}»? Все его начисления будут удалены.`,
    confirmText: "Удалить",
  }) === null) return;

  group.students.splice(studentIndex, 1);
  if (group.students.length === 0) groups.splice(groupIndex, 1);

  try {
    await saveGroups(groups);
    renderJournal();
  } catch (error) {
    console.error("Не удалось удалить студента:", error);
    groups = await readGroups();
    await showMessage("Не удалось сохранить удаление. Данные восстановлены.");
    renderJournal();
  }
};

const deleteGroup = async (groupName: string): Promise<void> => {
  const groupIndex = groups.findIndex((item) => item.name === groupName);
  const group = groups[groupIndex];
  if (!group) return;

  const typedName = await showDialog({
    title: "Удалить группу",
    message: `Введите название точно так, как оно указано в журнале: ${groupName}`,
    input: { label: "Название группы" },
  });
  if (typedName === null || typedName.trim() !== groupName) {
    if (typedName !== null) await showMessage("Название не совпадает. Группа не удалена.");
    return;
  }

  if (await showDialog({
    title: "Подтвердите удаление",
    message: `Удалить группу «${groupName}» и всех её студентов с начислениями?`,
    confirmText: "Удалить",
  }) === null) return;

  groups.splice(groupIndex, 1);
  try {
    await saveGroups(groups);
    renderJournal();
  } catch (error) {
    console.error("Не удалось удалить группу:", error);
    groups = await readGroups();
    await showMessage("Не удалось сохранить удаление. Данные восстановлены.");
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