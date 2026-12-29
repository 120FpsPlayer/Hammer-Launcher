'use strict';

/**
 * What the window's X does. Windows tells only windows that the session ends (shutting down, logging off). While „Mój serwer”
 * runs the launcher stays in the tray for it, and the server hears „stop” – the world is saved – in the few seconds Windows
 * gives. So the window is then only hidden: a launcher without one would hear nothing and be cut off with the server.
 */
const staysHidden = ({ tray, server, quitting, sessionEnding }) => Boolean(tray && server && !quitting && !sessionEnding);

module.exports = { staysHidden };
