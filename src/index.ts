import "./room-temperature-card";

const CARD_TYPE = "room-temperature-card";

window.customCards = window.customCards ?? [];
if (!window.customCards.some((card) => card.type === CARD_TYPE)) {
  window.customCards.push({
    type: CARD_TYPE,
    name: "Raumklima-Karte",
    description: "Zeigt die Temperatur oder Luftfeuchtigkeit eines Raums mit Home Assistant an.",
    preview: true,
  });
}
