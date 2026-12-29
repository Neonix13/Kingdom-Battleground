# Kingdom Battleground — Règles du jeu

Référence des règles telles qu'elles sont appliquées par le serveur. Les valeurs réglables se trouvent dans `public/js/rules.js` (fichier partagé serveur / navigateur) et dans les données d'équilibrage (`data/balance/*.json`).

## 1. Déroulé d'une partie

1. **Salle** : l'hôte choisit la carte, le budget (arrondi à la centaine) et les paramètres (voir §12). Chaque joueur choisit un général et un **drapeau** (royaume : Qin, Zhao, Wei, Chu, Yan, Qi, Han), qui donne sa couleur, puis se déclare **prêt** ; la partie démarre quand tous les joueurs humains sont prêts (ou quand l'hôte la lance). Un joueur sans drapeau au lancement reçoit celui du royaume de son général s'il est libre.
2. **Armée** : chaque joueur achète ses unités dans la limite du budget. Le général est ajouté gratuitement. L'hôte peut encore changer le budget ou revenir au salon.
3. **Déploiement** : toutes les unités sont **placées d'office** au hasard dans la zone de départ (le général d'abord, jamais sur une rivière) ; chacun les réarrange (poser une unité sur une autre des siennes échange leurs places) puis clique « Prêt ». Les zones ont toutes le même nombre de cases (4 × budget / 1000 + 2), choisies par un score (distance au centre de la zone, terrain, segments à franchir, éloignement des autres zones). Les positions adverses ne sont pas visibles.
4. **Mode par équipe** (option de l'hôte) : les joueurs sous le même drapeau sont **alliés** — ils se voient, ne peuvent pas s'attaquer, et gagnent ensemble quand il ne reste que des alliés.
5. **Bataille** : tours successifs jusqu'à la victoire (§9).

Vocabulaire : les troupes ont des **hommes**, les généraux de la **vitalité** (même champ `vitality` dans le code). 5 hommes = 1 **Go**.

## 2. Déroulé d'un tour

1. **Commandement** : tous les joueurs planifient en secret (déplacements, attaques, postures, capacités), puis valident.
2. **Résolution** : chaque unité joue à son tour, dans l'ordre d'**initiative** : Stratégie du général − distance au général + D20.
3. **Récupération** : moral, hommes et armure selon la posture, le terrain et la nuit.

Par tour, chaque unité a **une attaque** et **un test de défense**. Deux unités au corps à corps sont **engagées** : elles ne se déplacent plus ce tour, ont −1 vitesse au suivant, et se désengager coûte 20 de moral.

Détail complet, cas particuliers et fuite : [mode-simultane.md](mode-simultane.md).

L'ancien mode Tour par tour n'est plus proposé ; son code (`game/turns/sequential.js`) ne sert plus qu'au tutoriel.

## 3. Déplacement

La vitesse d'une unité est recalculée au début de chaque tour : vitesse de base + modificateur de posture, −1 la nuit, −1 si elle est engagée, au moins 1. La case de départ ne change pas la vitesse : le terrain se paie pas à pas.

Chaque pas coûte le **coût du terrain dans lequel on entre** :

| Terrain d'arrivée | Coût |
|---|---|
| Route, pont | 1/2 |
| Plaine, bâtiment | 1 |
| Forêt | 1,5 |
| Fleuve | 2 |

Puis on ajoute :

| Situation | Effet |
|---|---|
| **Pente montante** (case plus haute, sans falaise) | +1 par niveau gravi |
| Pente descendante | gratuite |
| Rivière (segment) | +1 |
| Barrière | +1 |
| **Falaise** | **infranchissable** (pour tout le monde) |
| **Cascade** | falaise traversée par un ruisseau : **infranchissable**, et **aucune échelle** ne peut y être posée ; ne bloque pas la vue |
| **Mur** | **infranchissable** |
| **Échelle** | coût fixe de **3** (pente ignorée) — infanterie et généraux seulement |
| **Escalier de pierre** | coût fixe de **2** (pente ignorée) — infanterie et généraux seulement ; monte au chemin de ronde des remparts, franchit une marche de rocher. Ne se sabote pas, ne se construit pas. Combattre à travers : attaquant en bas désavantagé (attaque −3 au corps à corps), défenseur avantagé (défense +2) — valeurs dans `data/balance/segments.json` |
| **Rampe** | pente praticable par tous (coût normal de la pente) posée sur un fort dénivelé pour éviter la falaise automatique |
| Cavalerie et chars | ne franchissent jamais falaises, murs, échelles ni escaliers |

- **Falaises automatiques** : entre deux cases voisines dont la hauteur diffère de **2 niveaux ou plus**, le bord est une falaise (infranchissable) même sans segment, sauf s'il porte un escalier, une échelle, une rampe, un pont ou une passerelle. Un seul niveau d'écart est une pente douce praticable. Même règle pour le serveur, l'IA, les aperçus et la 3D (`KBMapProps.effectiveSegments`, `public/js/mapProps.js`).
- **Remparts** : on ne monte sur le chemin de ronde (cases `decor.ramparts`) et on n'en descend que par un **escalier de pierre** ou une **échelle** ; tous les autres bords entre une case de rempart et une case voisine hors rempart sont des murs à pic (falaise), quelle que soit la hauteur. Le chemin de ronde reste continu d'une case de rempart à l'autre.
- **Au-dessus des portes** : chaque case de porte voisine d'un rempart a deux niveaux, le **passage** (en bas) et le **chemin de ronde** au-dessus (à la hauteur du rempart). On y monte depuis une case de rempart voisine, depuis le chemin de ronde d'une porte voisine ou par un escalier / une échelle posés sur le bord ; infanterie, tireurs et généraux seulement (ni cavalerie ni chars). L'unité du haut ne gêne pas le passage : une unité peut se trouver dessous en même temps. Au corps à corps, on ne l'atteint (et elle n'atteint) que par ces accès directs ; sinon seulement par des tirs, avec la portée et la ligne de vue habituelles (elle tire de la hauteur du rempart). Personne ne frappe l'unité juste au-dessus ou juste en dessous. En jeu : sur une case de porte, le clic choisit le niveau atteignable (ou celui où se trouve l'unité si les deux le sont) ; **Alt+clic** prend l'autre niveau.

- **Pas minimum** : une unité qui n'a encore rien dépensé de sa vitesse ce tour (changer de posture et se tourner n'en coûtent pas) peut toujours avancer d'**une case**, même si ce pas coûte plus que sa vitesse (sauf falaise, mur, ou échelle et escalier pour la cavalerie) ; ce pas consomme toute sa vitesse. Personne ne reste ainsi bloqué dans un fleuve (−1 vitesse) ou au pied d'une pente, même de nuit.
- On traverse ses alliés sans jamais s'arrêter dessus. On ne traverse pas un ennemi, sauf par la **percée** de la Charge.
- **Ennemi caché sur le chemin** (§7) : il est révélé, puis l'unité réagit selon sa posture, comme devant un ennemi visible ([mode-simultane.md](mode-simultane.md)).
- Les falaises bloquent le passage mais pas la vue.

### Marche sur plusieurs tours

- On peut donner à une unité une **destination hors de portée ce tour** : dès que l'unité est sélectionnée, le survol d'une case montre la route (la partie de ce tour en pointillés blancs, les tours suivants plus pâles, un disque numéroté là où chaque tour s'arrête — estimation avec la vitesse actuelle de l'unité), un clic donne l'ordre. Les étapes du chemin (Maj+clic / outil Étapes) peuvent elles aussi dépasser la portée du tour : le chemin devient alors une marche. Avec Maj+clic, la dernière étape est la destination.
- L'unité avance chaque tour de ce que sa vitesse paie (pas minimum compris) ; la suite est **préremplie** à la planification suivante. La route reste celle choisie (200 cases au plus).
- La marche **s'arrête** : à l'arrivée ; quand l'unité est au contact d'un ennemi visible (avant de repartir ou après avoir avancé) ; quand elle est arrêtée par un ennemi ; quand un bord devenu infranchissable barre la route ; quand l'unité fuit ; dès qu'on lui donne un autre ordre de déplacement ou d'attaque ; avec le bouton **STOP MARCHE** de la fiche d'unité.
- La route restante apparaît en pointillés pâles (couleur du joueur) sur la carte, avec les numéros de tour quand l'unité est sélectionnée ; la liste de l'armée et la fiche affichent **MARCHE**. Les autres joueurs ne voient jamais l'ordre de marche (seulement les déplacements qu'ils aperçoivent).
- Protocole : ordre `{ type: 'move', path, march: true }` (route complète, origine exclue) ; `cancel_march { unitId }`.

## 4. Postures

Changer de posture coûte **10 de moral** et aucune vitesse ; passer en **Repos** est gratuit (les généraux n'ont pas de posture). Les unités commencent en **Combat**. Chaque posture modifie vitesse, attaque, défense, puissance, intimidation, **courage**, esquive, précision et armure (au corps à corps et au tir) — valeurs dans `data/balance/stances.json`, page `/stances.html` et infobulle de chaque posture. Le **courage** du défenseur (et du terrain) est retranché de l'intimidation de l'attaquant.

| Posture | En bref |
|---|---|
| Marche | +1 vitesse, plus fragile |
| Combat | posture neutre de référence (tout à 0) |
| Charge | +2 vitesse, gros bonus de mêlée, −10 moral par tour ; élan (+1 puissance par case, maximum +5) et percée |
| **Repos** (remplace la Percée) | −1 vitesse, combat affaibli ; +1 armure, +10 moral et +5 hommes par tour ; **la nuit : +20 moral et +5 hommes supplémentaires** |
| Défense de combat | forte défense au corps à corps, −1 vitesse ; **renforcée la nuit** (+5 moral par tour) ; ne peut pas attaquer |
| Défense à distance | forte esquive contre le tir ; les archers peuvent tirer |
| **Riposte** | mêmes chiffres que Combat ; ne peut pas attaquer, mais arrête et frappe la première unité ennemie qui arrive à son contact |

**Angle d'attaque** : selon la direction d'où vient l'attaquant par rapport à l'orientation du défenseur et sa posture, l'attaquant gagne 0, +2 (flanc) ou +4 (dos) en attaque, puissance et intimidation, et le défenseur perd autant d'armure, de défense, de puissance et d'intimidation en riposte (`RULES.combat.angleMods`) :

| Posture du défenseur | face | avant-flanc | arrière-flanc | dos | arrière-flanc | avant-flanc |
|---|---|---|---|---|---|---|
| Marche | 0 | 2 | 2 | 4 | 2 | 2 |
| Combat, Riposte | 0 | 0 | 2 | 4 | 2 | 0 |
| Charge | 2 | 2 | 4 | 4 | 4 | 2 |
| Repos | 0 | 2 | 4 | 4 | 4 | 2 |
| Défense de combat | 0 | 0 | 0 | 4 | 0 | 0 |
| Défense à distance | 0 | 2 | 4 | 4 | 4 | 2 |

## 5. Combat

**Moral** : il peut devenir **négatif** (sans limite) ; une unité dont le moral passe **sous zéro** prend la fuite (à zéro, elle tient encore).

**Portée** : toujours 1 case en mêlée ; pour les tireurs, la portée de l'unité (archers 3, archers d'élite 4), +1 par niveau de hauteur au-dessus de la cible, −1 par niveau au-dessous (au moins 1). Un archer au contact de sa cible se bat en mêlée (la cible peut riposter). La cible doit être visible (§7) et ne pas être alliée.

Résolution (`RULES.combat`, `GameRoom._resolveCombat`, détail dans [postures-et-combat.md](postures-et-combat.md)) :

1. **Dés** : chaque Go lance 1 D20. Chaque D20 ≤ attaque effective est une **réussite**.
2. **Hommes tués** = réussites × puissance effective × 100 ÷ (100 + armure effective × Go du défenseur).
3. **Moral perdu** = réussites × (intimidation effective − courage du défenseur) ; sous 0, l'unité fuit.
4. **Défense** : automatique au corps à corps, une fois par tour ; ses réussites infligent des dégâts à l'attaquant. Aucune défense contre un tir.
5. **Généraux** : un seul D20, touchent toujours. Hommes tués = Force × (Force + D20) ÷ 2 × réduction d'armure ; moral perdu = Charisme × (Charisme + D20) ÷ 2.
6. **Orientation** : l'attaquant se tourne vers sa cible ; le défenseur ne se tourne qu'à son propre tour d'initiative.

**Motivation** (général) : D20 ≤ Charisme → les unités à Charisme/5 cases ou moins regagnent (Charisme − D20) × 10 de moral (et cessent de fuir à 1 de moral ou plus). **1** : réussite critique, moral au maximum. **20** : échec critique, −20 moral. Une motivation réussie rallie aussi les troupes sans général à portée (voir §8).

## 6. Jour et nuit

- La bataille commence à **8 h**. Chaque tour fait avancer l'heure ; l'hôte règle le nombre de **tours par demi-journée (5 à 20, 12 par défaut** → 1 h par tour).
- Jour : 6 h – 18 h. **Nuit : 18 h – 6 h** (avec le réglage par défaut, la nuit tombe au tour 11).

| Effet de nuit | Valeur |
|---|---|
| Vision | ×0,5 (minimum 2 cases) |
| Vitesse | −1 en début de tour (minimum 1) |
| Attaque | −2 au corps à corps, −3 au tir |
| Repos | +20 moral et +5 hommes par tour en plus |
| Défense de combat | +5 moral par tour |

## 7. Vision et embuscades

Règles combinées de l'ami (vision) et de l'embuscade (`RULES.vision`, `RULES.concealment`) :

- **Brouillard de guerre** : chaque unité voit à 3 cases (les généraux à leur Stratégie), 2 cases depuis une forêt ; depuis l'extérieur, on ne voit dans une forêt que ses **2 premières rangées** de cases ; la hauteur allonge la vue (+1 par niveau au-dessus de la case regardée).
- **Ligne de vue** (`RULES.vision.los`, `game/los.js`) : une case n'est vue que si la ligne droite entre l'œil de l'unité (hauteur de sa case + 0,6 niveau) et la case visée (+ 0,4 niveau) n'est coupée par rien. La ligne est suivie case par case (deux tracés légèrement décalés de part et d'autre : un rayon qui frôle un coin passe si l'un des deux est libre). La bloquent :
  - le **relief** : toute case traversée dont le sol est plus haut que la ligne (crêtes, montagnes, remparts : au pied du mur de Kankoku on ne voit pas la plaine, du chemin de ronde si) ;
  - les **forêts** : leurs cimes (+1,2 niveau), sauf jusqu'à 2 cases de l'observateur (4 pour un espion : on voit la lisière) et sauf pour un **général** au-dessus d'elles (il voit par-dessus une forêt plus basse que sa case) ;
  - les **bâtiments** (+1 niveau) ;
  - les **murs** posés sur un côté de case (segment « mur », +1,5 niveau au-dessus du côté le plus haut) ; les barrières, chevaux de frise, échelles et escaliers ne bloquent pas la vue, les falaises sont prises en compte par le relief.
- **Depuis un bâtiment** : une unité voit sa pièce (sa case) et les pièces voisines (cases de bâtiment adjacentes), et l'extérieur par ses propres ouvertures (toute ligne qui ne traverse aucune autre case de bâtiment) ; elle ne voit pas une pièce située derrière une autre. En 3D, le toit et le haut des murs du bâtiment s'effacent quand une de vos unités y est (ou l'unité sélectionnée).
- **Espion** : voit à **6 cases** (4 depuis une forêt) et **voit l'intérieur des forêts jusqu'à 4 cases**.
- **Général en hauteur** : +2 de vue par niveau de sa case, dans toutes les directions ; il voit **derrière** une forêt plus basse que lui, mais pas **dedans** au-delà de 2 cases.
- **Assassin** : invisible pour un ennemi qui n'a **aucune unité à 4 cases** ou moins, quel que soit le terrain.
- **Unités cachées** : une unité en **forêt** ou dans un **bâtiment** est invisible pour l'ennemi, même dans sa vision, sauf si :
  - une unité ennemie lui est **adjacente** ;
  - un **espion** ennemi est à **4 cases** ou moins (il voit dans les forêts jusqu'à cette distance) ;
  - elle a **attaqué** (ou s'est défendue au corps à corps) : elle reste révélée jusqu'à la fin du tour suivant.
- On ne peut pas attaquer une unité qu'on ne voit pas. Vos propres unités cachées sont signalées comme « camouflées ». Les alliés (mode par équipe) se voient toujours.
- Un joueur **éliminé** regarde la suite de la partie avec la vision réunie des joueurs encore en vie.

## 8. Duel de généraux

Quand un général attaque un général ennemi au corps à corps, c'est un **duel à mort**, automatique : ils frappent chacun leur tour (l'attaquant d'abord), avec le calcul des généraux du §5, jusqu'à la mort de l'un.

- Les unités du vainqueur à 5 cases ou moins gagnent 10 % de moral maximum.
- Un général dont la vitalité tombe à 0 meurt : son camp est éliminé.
- La phase de duel jouable décrite dans [refonte-tour.md](refonte-tour.md) n'est pas encore faite.

### Troupes sans général

- Quand une armée perd son général, chacune de ses unités perd **son moral maximum** en moral : elles sont toutes **en déroute** et fuient à leur tour d'initiative, avec leur dé seul. Aucune ne sort de la carte.
- Un autre général (allié ou ennemi) qui les a à portée de motivation et **réussit sa motivation** les **rallie** : elles cessent de fuir et passent sous son contrôle (elles agiront au tour suivant). Un échec ne les rallie pas.

## 9. Objectifs et victoire

- **Mode de victoire** (réglage de la salle) : **annihilation** (par défaut : pas d'objectifs ni de score) ou **capture** (objectifs et points).
- En mode capture, certaines cartes ont des **objectifs** (drapeaux). On capture un objectif en ayant une unité dessus **à la fin de la résolution** ; il reste à son propriétaire jusqu'à ce qu'un autre le prenne (il redevient neutre si son propriétaire est éliminé).
- Au début de chaque tour, chaque objectif tenu rapporte ses **points** (1 par défaut, indiqué sur la carte).
- **Conditions de victoire** :
  1. être le dernier camp dont le général est en vie (mode par équipe : il ne reste que des alliés) ;
  2. mode capture : atteindre le **seuil de points de victoire** (réglage) ;
  3. mode annihilation : à la **limite de tours** (réglage, 0 = illimité), l'**armée la plus forte** l'emporte : valeur en or des unités restantes, en proportion de leur vitalité (généraux non comptés), additionnée par camp ou par équipe ; à égalité, match nul.

## 10. Capacités des généraux

| Général | Capacité | Recharge | Effet |
|---|---|---|---|
| Ou Ki | Sourire du Monstre | 3 | Puissance de l'armée +2 pendant 2 tours ; moral −1 pour les armées en infériorité numérique |
| Mou Bu | Poing du Titan | 3 | Choisir une armée ennemie : son armure −1 pendant 2 tours |
| Ri Boku | Vision du Sage | 2 | Révèle les unités ennemies cachées dans votre vision jusqu'au tour suivant |

## 10 bis. Capacités des unités

Chaque type d'unité a une capacité (champ `bonusType` de `data/balance/units.json`, texte dans `bonus`). Les règles de l'ami priment ; les capacités actives ajoutées avant la fusion (Saboter, Disparaître, Construire un pont / une barrière / brûler) sont gardées quand elles ne le contredisent pas. Les valeurs se règlent dans l'éditeur d'équilibrage (`bonusValue`, `bonusRange`, `bonusCost` ; défauts : `RULES.abilities` dans `public/js/rules.js`). Les capacités actives se lancent avec le bouton **Capacité** (touche C) et font partie de l'ordre de l'unité.

| Unité | Règle appliquée |
|---|---|
| Piétaille | **+10 moral** au début de chacun de ses tours si son général est dans le rayon **Charisme ÷ 5**. |
| Soldats | Après **leur attaque**, une unité ennemie à **moins de 10 %** de ses hommes est exécutée (jamais un général, pas en se défendant). |
| Phalange | **+20 armure** contre les tirs. |
| Lancier | **+6 puissance** contre la cavalerie et les chars (en attaque et en défense) ; **+20 armure** contre les tirs. |
| Espion | Vision : 6 cases (4 en forêt), voit dans les forêts jusqu'à 4 cases, révèle les unités cachées à 4 cases (§7). Garde l'action **Saboter** (2 vitesse : détruit pont, passerelle, échelle, barrière ou chevaux de frise voisins). |
| Assassin | **Invisible** pour un ennemi sans unité à 4 cases ou moins. Garde l'action **Disparaître** (2 vitesse, aucun ennemi visible à 6 cases : caché jusqu'à la fin de la journée). L'avantage au premier jet de la journée est retiré (il n'a plus de sens avec plusieurs dés). |
| Cavalier léger | **+1 vitesse** en début de tour sans ennemi adjacent. Il ne repart pas après avoir frappé. |
| Cavalier lourd | **50 %** du moral qu'il inflige frappe aussi les unités ennemies adjacentes à sa cible (pas les généraux). Le bonus en Charge d'avant la fusion est retiré. |
| Archer, Archer d'élite | La cible ne fait aucun jet de défense. Portée 3 et 4 cases (± hauteur). |
| Bâtisseurs | Ne peuvent pas construire après avoir attaqué ; jusqu'à 2 de vitesse. **Échelle** sur une falaise, **chevaux de frise** sur une arête libre (règle de l'ami, action `build_segment`) ; gardent aussi barrière, pont sur une rivière et forêt brûlée. |
| Char | Combat normalement ; comme les autres, il ne traverse un ennemi que par la percée de la Charge. |

Les modifications de carte (sabotages, constructions, forêts brûlées) sont gardées avec la partie et visibles de tous.

## 11. Information

- Vous ne recevez que ce que vous voyez : un combat entre d'autres joueurs n'est montré que si vous voyez l'une des deux unités, et l'unité que vous ne voyez pas apparaît comme « Unité inconnue », sans le détail des jets.
- Les déplacements ennemis ne sont animés que sur la partie visible du trajet.
- **Spectateurs** (réglage de l'hôte) : vision **complète** (tout en direct), **différée** (positions du tour précédent, sans les combats en direct) ou **aucune**. Après la partie, tout est visible.
- **Fiches de combat** : réglage « Fermeture des fiches » (réglages 3D) — *manuelle pour mes combats* (par défaut : la fiche d'un combat où l'une de vos unités est engagée reste affichée jusqu'à ✕, Espace, Échap ou un clic ; les autres se ferment seules), *toujours manuelle* ou *automatique*. Chaque combat de la partie se rouvre depuis le journal (bouton **FICHE** sur chaque entrée de l'historique) ou le bouton **Dernier combat** au-dessus du fil d'événements ; ◀ ▶ (ou les flèches du clavier) passent d'un combat à l'autre du même tour. Pendant la relecture, les fiches restent petites et se ferment seules pour ne pas bloquer la lecture.

## 12. Paramètres de salle (hôte)

| Paramètre | Valeurs | Défaut |
|---|---|---|
| Carte, budget (arrondi à 100) | — | défaut, 2500 |
| Mode par équipe | oui / non | non |
| Tours par demi-journée | 5 – 20 | 12 |
| Nombre de tours maximum | 0 (illimité) – 200 | 0 |
| Points de victoire pour gagner | 0 (désactivé) – 1000 | 0 |
| Minuteur de planification | 0 (aucun) ou 15 – 600 s | 90 |
| Vision des spectateurs | complète / différée / aucune | complète |

## 13. Fin de bataille

- Un **récapitulatif** présente, par joueur et par unité : dégâts infligés et subis, éliminations, pertes, objectifs pris, points, duels.
- Le **replay** de la bataille peut être revu (page Replay) et téléchargé au format JSON ; la salle est supprimée 30 minutes après la fin.
