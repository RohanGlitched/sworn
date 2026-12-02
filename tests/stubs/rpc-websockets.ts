// Tests never open a websocket; web3.js only needs these names to load.
export class CommonClient {}
export class WebSocket {}
export default { CommonClient, WebSocket };
