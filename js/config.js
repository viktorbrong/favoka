/* Настройки магазина «Фавока».
   customer — данные, которые подставляются в заявку (имя и телефон менять нельзя, комментарий можно).
   telegram — чат-бот по заказам: токен бота от @BotFather и chat_id чата/канала,
              куда присылать PDF с заказами. */
window.FAVOKA_CONFIG = {
  brand: "Фавока",
  customer: {
    name: "Артур",
    phone: "8 999 988-91-23",
    comment: "три дня"
  },
  telegram: {
    botToken: "9163143240:AAHnw7-ejVKVqVR-JFxwypusFxTI0Rlh2No",
    chatId: "409298397"      // ID чата «Заказы» (личный чат с ботом = Telegram ID владельца)
  }
};
