'use strict';

/**
 * „Skąd to wiemy”: who measured it and what came out. Only tests somebody else can repeat; what nobody has measured has no entry here and says so in its text.
 * gives: the words on the tag (never a promise – „do”, „ok.”), text: what was tested, name + url: where to read it.
 */
module.exports = {
  /* what holds a computer back */
  xmp: { gives: '+4–12% FPS', text: '13 gier, pamięć na ustawieniach fabrycznych i na XMP / EXPO. Najwięcej zyskały procesory bez dużej pamięci 3D.', name: 'TechSpot', url: 'https://www.techspot.com/review/2866-ddr5-ram-stock-vs-xmp-expo/' },
  single: { gives: 'jedna kość: −12% FPS', text: 'Ryzen 7 9700X w 1080p: jedna kość zamiast dwóch to średnio 12% FPS mniej i 16% mniej w najgorszych chwilach.', name: 'TechSpot', url: 'https://www.techspot.com/article/3066-single-stick-vs-dual-channel-ram/' },
  ryzenwin: { gives: 'do ok. +10% FPS', text: 'Poprawka KB5041587 (jest w Windowsie 11 24H2 i nowszych) przyspieszyła Ryzeny 9000 w grach średnio o około 10%, starsze o mniej.', name: 'Hardware Unboxed (Digital Trends)', url: 'https://www.digitaltrends.com/computing/amd-zen-5-zen-4-windows-update-boosts-performance/' },
  hvci: { gives: 'zwykle 2–5% FPS', text: '15 gier na RTX 4090: średnio około 5% FPS, w najgorszych chwilach 6–9%. W nowszych testach bywa to 2%, a czasem nic.', name: 'Tom’s Hardware', url: 'https://www.tomshardware.com/news/windows-vbs-harms-performance-rtx-4090' },
  laptopmode: { gives: '+2–20% FPS', text: 'Ten sam laptop w trybie zrównoważonym i wydajnym: od 2% do ponad 20% różnicy, najczęściej 10–15%.', name: 'Notebookcheck', url: 'https://www.notebookcheck.net/Lenovo-Legion-9-18-performance-drops-by-over-20-percent-if-set-to-Balanced-mode.1115218.0.html' },
  nvfilters: { gives: '+3–6% FPS', text: 'Włączone filtry gier w NVIDIA App zabierały średnio 3–6% FPS, a w najgorszej grze 15% – także wtedy, gdy nikt ich nie używał.', name: 'Tom’s Hardware', url: 'https://www.tomshardware.com/pc-components/gpus/we-tested-nvidia-app-performance-problems-games-run-up-to-15-percent-slower-with-the-app' },
  wifi: { gives: '5 GHz: −35% opóźnienia', text: 'Pomiar tysięcy urządzeń w sieci uczelni: 5 GHz miało średnio o 35% niższe opóźnienie niż 2,4 GHz, a co setny pakiet przez Wi-Fi szedł ponad 250 ms.', name: 'WiFiSeer, MobiSys 2016', url: 'https://zmy.io/files/mobisys16-WiFiSeer.pdf' },
  location: { gives: 'skoki 250–450 ms', text: 'Na jednym z opisanych komputerów Windows szukał sieci co 14 sekund i ping skakał do 250–450 ms. Po wyłączeniu lokalizacji najwyższy wynosił 11 ms.', name: 'Microsoft Learn (forum)', url: 'https://learn.microsoft.com/en-us/answers/questions/6067926/' },
  arcbar: { gives: 'do +24% FPS', text: 'Karta Arc A770 bez Resizable BAR miała w testach średnio około 24% FPS mniej.', name: 'TechPowerUp (Tom’s Hardware)', url: 'https://www.tomshardware.com/news/arc-a770-loses-25-percent-performance-without-resizable-bar' },
  /* settings */
  calm: { gives: 'do 2× więcej FPS przy zajętym tle', text: 'Nasz test na Windowsie: próbna gra obok programów, które zajmowały cały procesor, przyspieszyła ze 163 do 347 FPS, a w najgorszych chwilach z 19 do 332. Gdy w tle nic nie pracuje, różnicy nie zobaczysz. Microsoft zmierzył tym samym trybem o 14–76% szybszą reakcję programów.', name: 'własny pomiar, Microsoft DevBlogs', url: 'https://devblogs.microsoft.com/performance-diagnostics/reduce-process-interference-with-task-manager-efficiency-mode/' },
  background: { gives: '5–10% w najgorszych chwilach', text: 'Film w przeglądarce i rozmowa na Discordzie zabrały sześciordzeniowemu Ryzenowi 10%, a ośmiordzeniowemu 5% najniższych FPS.', name: 'TechSpot', url: 'https://www.techspot.com/article/2503-cpu-multitasking-benchmark/' },
};
