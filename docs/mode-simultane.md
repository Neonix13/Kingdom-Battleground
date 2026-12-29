# Déroulé d'un tour — règles appliquées

Tous les joueurs donnent leurs ordres en même temps, en secret, puis le serveur joue les unités **une par une, dans l'ordre d'initiative**. C'est le seul mode proposé (salon et solo) ; l'ancien mode Tour par tour ne sert plus qu'au tutoriel.

La règle voulue par l'auteur est dans [refonte-tour.md](refonte-tour.md) ; ce fichier décrit ce que fait le code. Calcul d'un combat et effets des postures : [postures-et-combat.md](postures-et-combat.md).

| Fichier | Rôle |
|---|---|
| `game/turns/simultaneous.js` | planification, validation des ordres, récupération, marches ; protocole en tête de fichier |
| `game/rules/resolve.js` | résolution unité par unité et cas particuliers |
| `game/rules/initiative.js` | jets d'initiative et égalités |
| `game/rules/engagement.js` | unités bloquées en combat, désengagement |
| `game/rules/flight.js` | fuite et ralliement |
| `game/rules/pathing.js` | contournement, approche, case d'attaque |
| `game/rules/timeline.js` | chronologie envoyée à chaque joueur, filtrée par le brouillard |
| `public/js/simultaneous.js` | planification et relecture dans le navigateur |

Valeurs réglables : `RULES.turn` et `RULES.simultaneous` dans `public/js/rules.js`.

## 1. Le commandement

1. **Vitesse** : vitesse de base + posture, −1 la nuit, **−1 si l'unité commence le tour engagée**, au moins 1.
2. **Planification** : les ordres (`set_orders`) ne sont jamais envoyés aux autres joueurs ni aux spectateurs.
3. **Validation** : « Ordres prêts » (`commit_orders`), annulable (`cancel_commit`) tant que la résolution n'a pas commencé. Chacun voit qui a validé, jamais quoi.
4. La résolution démarre quand tous les joueurs en vie ont validé, ou à la fin du minuteur (les ordres déjà donnés sont joués). Un joueur déconnecté compte comme prêt au bout de 30 s, et abandonne après 10 min.

| Ordre | Effet |
|---|---|
| **Déplacer** | suit le chemin tracé, dans la limite de la vitesse |
| **Attaquer** une unité visible | l'unité s'approche si besoin, puis frappe au contact, ou tire si elle est à portée. Impossible en **Riposte** et en **Défense de combat** |
| **Tenir** | ne bouge pas (unité sans ordre) |
| **Motiver** (général) | prend tout son tour |

Options d'un ordre :

- **Posture** : au départ, à l'arrivée ou à une étape du trajet (`stance`, `stanceAt`, `stanceSteps`). Elle prend effet à ce moment-là et coûte **10 de moral**, 0 vitesse. Passer en **Repos** est gratuit. Une posture prévue plus loin que l'endroit où l'unité est arrêtée est prise sur place.
- **Orientation finale** : gratuite.
- **Capacité** du général ou de l'unité : utilisée au tour d'initiative de l'unité, avant son déplacement ; celle d'une unité coûte de la vitesse.
- **Marche sur plusieurs tours** : la suite de la route est préremplie au tour suivant. Elle s'annule si l'unité n'est pas arrivée au bout de sa part du tour, est au contact d'un ennemi ou fuit.
- **Pas minimum** : une unité qui n'a rien dépensé peut toujours avancer d'une case.

Le serveur ne vérifie que le coût des chemins : une unité cachée sur le trajet se découvre pendant la résolution.

## 2. La résolution

### Initiative

Score = **Stratégie du général − distance au général + D20**. Le général est à distance 0. Sans général en vie, le dé seul. Le plus grand score joue d'abord. Égalités : la plus proche de son général, puis le plus grand dé, puis le plus de moral, puis le plus d'hommes, puis au hasard.

Chaque joueur ne voit que l'initiative de **ses** unités : celle des ennemis révélerait la distance à leur général.

### Tour d'une unité

Capacités, posture de départ, déplacement (avec les postures prévues en route), attaque, orientation finale. Une unité tuée avant son tour ne joue pas ; une unité mise en fuite avant son tour fuit au lieu d'exécuter ses ordres. Si la partie se termine pendant la résolution, tout s'arrête.

- **Une attaque et un test de défense par tour** et par unité, généraux compris. Le défenseur se défend même s'il a déjà joué.
- **Tir** : la cible ne se défend pas, garde son test de défense et n'est pas arrêtée. Pas de tir de réaction : un tireur ne tire que sur ordre. Quand la cible est hors de portée, un clic calcule une approche : le tireur s'arrête et tire dès qu'elle est à portée, et ne bouge pas si elle s'est éloignée en Éparse, Défense ou Repos. Un trajet tracé avec des étapes est toujours suivi jusqu'au bout.
- **Corps à corps** : les deux unités sont **engagées**. Elles ne peuvent plus se déplacer ce tour, mais peuvent encore se tourner, changer de posture et attaquer à leur tour si leur cible est à portée.
- **Désengagement** : quitter le contact de soi-même coûte **20 de moral**, une seule fois quel que soit le nombre d'ennemis. Les généraux ne paient rien.

### Cas particuliers

| Cas | Marche | Combat (et généraux) | Charge | Riposte | Déf. de combat, à distance, Repos |
|---|---|---|---|---|---|
| **La cible est partie** | va sur son ancienne case, sans frapper | la poursuit ; choisit la meilleure case : dos, flanc, hauteur, terrain, puis la plus proche | comme Combat | n'attaque pas | ne bouge pas |
| **Ennemi visible sur le chemin** | s'arrête devant | contourne, ou s'approche au mieux | tente la **percée** | s'arrête devant | ne part pas |
| **Ennemi caché sur le chemin** (il est révélé) | s'arrête devant | contourne | tente la percée | s'arrête devant | s'arrête devant |

- **Cible hors de vue** (Combat, Charge) : l'unité va vers le dernier endroit connu et change de route si elle la retrouve.
- **Points de passage** : parcourus avant d'appliquer ces règles.
- **Alliés** : on les traverse sans jamais s'arrêter dessus ; à défaut, arrêt sur la dernière case libre.
- **Pas de zone de contrôle**, sauf la **Riposte** : une unité qui arrive au contact d'un ennemi en Riposte est arrêtée et frappée. Elle se défend et garde son orientation ; les deux sont engagées. Une seule fois par tour. Si l'arrivant venait l'attaquer et que cette première case de contact est celle de son attaque, c'est lui qui frappe.
- **Percée** (Charge) : D20 ≤ attaque. Les deux unités s'infligent des dégâts dans tous les cas. Réussie : l'unité passe et garde son attaque. Ratée : elle est arrêtée et engagée. Sans case libre derrière l'ennemi à portée de vitesse, pas de test : elle s'arrête devant.
- **Élan** (Charge) : +1 puissance par case parcourue, maximum +5, remis à zéro après chaque attaque.
- **Charge sans avoir bougé** : l'unité repasse en Combat, gratuitement.
- **Attaquée par plusieurs ennemis** : à son tour, une unité sans attaque ni orientation prévue se tourne vers son dernier attaquant. Les autres sont libérés, sans malus.
- **Engagée, elle attaque un autre ennemi** : elle paie le désengagement, se tourne, puis attaque. Attaquer l'ennemi déjà au contact ne coûte rien.
- **Tireur** : même règles que « la cible est partie » s'il n'a plus sa cible à portée. S'il ne tire pas, seul son propriétaire l'apprend.

### Fuite et ralliement

- Une unité fuit quand son moral passe **sous 0**. Elle ne sort plus de la carte.
- À son tour, elle regarde les unités à 10 cases ou moins : +10 par alliée adjacente, +9 à 2 cases, etc. ; autant en moins par ennemie. Total positif : posture **Repos** (gratuite). Sinon : posture **Marche** (10 de moral).
- Dans les deux cas, elle va sur la case accessible la plus loin des ennemis qu'elle voit, en payant le désengagement si elle était engagée.
- Elle redevient contrôlable à **1 de moral ou plus**, si son général est en vie.

### Récupération

Moral, hommes (Vitalité pour un général) et armure selon la posture, le terrain et la nuit. Puis objectifs, recharges, effets, heure et conditions de victoire.

## 3. Relecture

Chaque client rejoue sa chronologie : traits d'initiative (Stratégie − distance, dé, total), puis chaque unité à son tour, mise en avant. Les unités engagées continuent à se battre à l'écran.

Durée d'un pas : 0,35 s ; +1,3 s pour un combat, +9 s pour un duel, +2,5 s pour l'initiative ; 0,12 s pour une unité qui ne fait rien ; 1,5 s au moins en tout (`RULES.simultaneous.playback`). Le minuteur du tour suivant démarre à la fin de cette durée. On peut passer la relecture.

## 4. Brouillard et information

- Chacun voit ses unités, les déplacements ennemis dans sa vision, les apparitions et disparitions, et les combats dont il voit au moins un camp (l'autre reste anonyme). Le détail des jets va à l'attaquant, et au défenseur s'il voyait l'attaquant.
- Les pas sans événement visible sont retirés et numérotés par joueur : ni la durée ni les numéros ne trahissent une unité cachée.
- Un sabotage ou une construction est montré à tous, sans son auteur.
- Spectateurs : tout en vision complète, rien en vision différée ou aucune.
- Reconnexion : les ordres sont restaurés, ou la relecture reprend où elle en était.

## 5. Déterminisme

Tous les dés passent par `room._random()`, initialisé par la **graine** du tour (journal du serveur et replay). Même salle + mêmes ordres + même graine = même résultat.
