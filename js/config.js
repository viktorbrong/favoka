/* Настройки магазина «Фавока».
   customer — данные, которые подставляются в заявку (имя и телефон менять нельзя, комментарий можно).
   relayUrl — посредник (Netlify Function): принимает состав заказа и сам отправляет PDF в Telegram-бот заказов. */
window.FAVOKA_CONFIG = {
  brand: "Фавока",
  customer: {
    name: "Артур",
    phone: "8 999 988-91-23",
    comment: "три дня"
  },
  relayUrl: "https://favoka-orders-relay.netlify.app/api/orders"
};
