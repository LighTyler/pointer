import "./style.css";
import QRCode from "qrcode";

// Получаем элементы HTML
const form = document.querySelector<HTMLFormElement>(
  "#student-form"
)!;

const nameInput = document.querySelector<HTMLInputElement>(
  "#student-name"
)!;

const groupInput = document.querySelector<HTMLInputElement>(
  "#student-group"
)!;

const qrSection = document.querySelector<HTMLElement>(
  "#qr-section"
)!;

const qrCanvas = document.querySelector<HTMLCanvasElement>(
  "#qr-canvas"
)!;

const errorMessage = document.querySelector<HTMLParagraphElement>(
  "#error-message"
)!;

const downloadButton = document.querySelector<HTMLButtonElement>(
  "#download-button"
)!;

// Создание QR-кода
form.addEventListener("submit", async (event: SubmitEvent) => {
  event.preventDefault();

  const name = nameInput.value.trim();
  const group = groupInput.value.trim();

  if (!name || !group) {
    showError("Заполни все поля.");
    return;
  }

  try {
    await QRCode.toCanvas(
      qrCanvas,
      name + "|" + group,
      {
        width: 300,
        margin: 2,
        errorCorrectionLevel: "M",
      }
    );

    qrSection.hidden = false;
    errorMessage.textContent = "";
  } catch (error) {
    console.error("Ошибка генерации QR-кода:", error);

    showError("Не удалось создать QR-код.");
  }
});

// Скачивание QR-кода
downloadButton.addEventListener("click", () => {
  const link = document.createElement("a");

  link.download = "student-qr.png";
  link.href = qrCanvas.toDataURL("image/png");

  link.click();
});

// Вывод сообщения об ошибке
function showError(message: string): void {
  errorMessage.textContent = message;
}