# Rob OS für Samsung

Fork von [Free My TV](https://github.com/simbasjungles/free-my-tv) mit dem Liquid-Glass-Design von
Rob OS ([robo7722/lg-luma](https://github.com/robo7722/lg-luma)), ohne Retro-TV-Design.

- `web/robos.css`: dunkles Glas mit Lichtkante, Bing-Bild des Tages, Linse und Ring, Boot-Animation
- `web/robos.js`: Linse/Ring fließen wie ein Tropfen (`liquid_glide`), Klicktöne, Bing-Bild, Boot und gestaffelter Aufbau
- `web/robos/`: Töne, Rob-OS-Zeichen und Ersatz-Hintergrund aus lg-luma
- App-ID `RobOSSmTV1.RobOS`, Name „Rob OS“, Standard-Theme dunkel

Bauen: `python3 tizen/build.py --generic` → `FreeMyTV-tizen.wgt` (unsigniert; signiert und installiert mit Apps2Samsung
oder `python3 tizen/build.py --sign <profil>` + `python3 tizen/install.py <TV-IP>`).
