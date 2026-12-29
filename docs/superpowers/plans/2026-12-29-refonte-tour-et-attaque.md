# Refonte du tour et de l'attaque — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** remplacer la résolution simultanée « case par case » par une résolution unité par unité, dans l'ordre d'initiative, avec les 13 cas particuliers, la défense automatique et les généraux à 5 stats.

**Architecture:** la planification secrète (`game/turns/simultaneous.js`) et le protocole restent. `game/rules/resolve.js` est réécrit : initiative, puis activation de chaque unité, puis récupération. Il est découpé en petits modules (`initiative.js`, `timeline.js`, `engagement.js`, `flight.js`). La chronologie envoyée aux clients garde son format `[{ t, events }]`, avec quelques événements en plus. Le calcul d'un combat reste dans `GameRoom._resolveCombat`.

**Tech Stack:** Node (CommonJS), `node:test`, client en scripts simples + three.js.

**Spec:** `docs/refonte-tour.md`

## Décisions prises avec l'auteur (29/12/2026)

- **Riposte** : 7e posture, id `riposte`, mêmes chiffres et angles que Combat (tout à 0).
- **Général mort** : joueur éliminé, troupes en fuite ; elles jouent leur fuite avec leur dé seul.
- **Duel** : automatique, à mort, avec les nouvelles formules. La phase de duel jouable est hors de ce plan.
- **Mode Tour par tour** : retiré du salon et du solo ; son code reste en place.

## Interprétations à confirmer (la spec ne les précise pas)

1. Le tir de réaction des tireurs en Éparse disparaît : un tireur ne tire que sur ordre.
2. L'ordre « Charge » disparaît : on charge en attaquant en posture Charge. Le +1 puissance par case ne vaut qu'en posture Charge.
3. Un général, qui n'a pas de posture, se comporte comme une unité en Combat dans les cas 1, 3 et 5.
4. Les 10 et 20 de moral se paient toujours, même si le moral passe sous 0 : l'unité fuira alors à son prochain tour d'initiative.
5. Quitter le contact de plusieurs ennemis coûte 20 de moral une seule fois.
6. Une unité en fuite ne sort plus de la carte.
7. Percée sans case libre derrière l'ennemi à portée de vitesse : pas de test, A s'arrête devant.
8. Le défenseur ne se tourne plus au moment où il est attaqué, mais à son tour d'initiative (généralisation du cas 7). Sans orientation ni attaque prévue, il se tourne vers son dernier attaquant.
9. Le joueur voit le détail de l'initiative de ses propres unités seulement : celui des ennemis trahirait la distance à leur général.

## Global Constraints

- 5 hommes = 1 Go, arrondi inférieur, au moins 1 Go ; chaque Go lance un D20.
- Changer de posture : 10 de moral, 0 vitesse ; vers Repos : gratuit. Se désengager : 20 de moral. Unité engagée au début du tour : −1 vitesse. Vitesse minimale 1.
- Un test d'attaque et un test de défense par unité et par tour (la percée ne consomme pas l'attaque).
- Riposte et Défense au combat n'attaquent jamais, ni au contact ni en tirant. La Riposte frappe seulement par sa réaction.
- Percée : D20 ≤ stat d'attaque. Élan : +1 puissance par case, maximum +5, remis à zéro après chaque attaque.
- Fuite si moral < 0 ; contrôle rendu si moral ≥ 1.
- Tous les dés passent par `room._random()` : même salle + ordres + graine = même résultat.
- Brouillard : aucun événement ne révèle une unité que le destinataire ne voit pas.
- « Hommes » pour les troupes, « Vitalité » pour les généraux, partout dans l'interface. Le champ interne reste `vitality`.
- Aucun changement des bonus propres aux unités. Pas de commentaires inutiles. Commit et push après chaque tâche ; jamais de force-push.
- Référence avant travaux : 213 tests réussis, 1 ignoré, 1 échec déjà présent (`tests/bots.test.js:223`).

## Review Focus

- Unité tuée ou mise en fuite avant son tour d'initiative : elle n'exécute pas ses ordres (tâche 4).
- Partie terminée au milieu de la résolution (général tué) : arrêt net, aucune activation ensuite (tâche 4).
- Unité entièrement entourée, en fuite ou qui contourne : elle reste sur place, sans boucle ni erreur (tâches 5 et 6).
- Marche sur plusieurs tours interrompue par un combat ou une Riposte : elle s'annule (tâche 5).
- Sauvegarde puis reprise entre deux tours : l'engagement est conservé (tâche 3).

---

### Task 1: Données, posture Riposte et stats des généraux

**Files:**
- Modify: `data/balance/stances.json`, `data/balance/generals.json`, `data/balance/schema.js`, `public/js/rules.js`, `game/GameRoom.js` (`submitArmy`)
- Test: `tests/refonteData.test.js`

**Interfaces:**
- Produces: `RULES.turn = { stanceMorale: 10, freeStances: ['repos'], disengageMorale: 20, engagedSpeed: 1, noAttackStances: ['riposte', 'defense_combat'], charge: { perHex: 1, max: 5 }, flight: { radius: 10 } }` ; `RULES.combat.angleMods.riposte = [0, 0, 2, 4, 2, 0]` ; `RULES.combat.general = { armorGo: 20 }`.

- [ ] **Step 1: tests** : `stances.riposte` a tous les modificateurs de `combat` ; `validateTable` accepte les deux tables ; les 11 généraux ont exactement les valeurs du tableau de la spec (dont Ou Ki 550/13/13/13/14 et Go Hou Mei 120/10/10/17/13) ; aucun n'a `power` ni `intimidation` ; un général créé par `submitArmy` non plus.
- [ ] **Step 2:** `node --test tests/refonteData.test.js` → échec.
- [ ] **Step 3:** données et schéma (vitalité des généraux : maximum 2000, champs `power` et `intimidation` retirés). Icône de Riposte : `/icons/riposte.svg`, au style des six autres.
- [ ] **Step 4:** test réussi, puis commit.

### Task 2: Calcul du combat

**Files:**
- Modify: `game/GameRoom.js` (`_resolveCombat`, `_applyCombat`, `_resolveDuel`, `effectiveDefense`, `previewAttack`)
- Test: `tests/refonteCombat.test.js` ; adapter `tests/engine.test.js`, `tests/abilities.test.js`

**Interfaces:**
- Produces: `_resolveCombat(attacker, target, isCac, defends: boolean, extra)` avec `extra = { power }` ; `_applyCombat(...)` met `isFleeing = true` sous 0 de moral sans changer la posture ; `_resolveDuel(...)` rend toujours un mort.

- [ ] **Step 1: tests**, avec `room._rng` fixé :
  - général → troupe : `round(F × (F + d20) / 2 × 100 / (100 + armure × Go))` hommes et `round(C × (C + d20) / 2)` moral ; mêmes formules quand il se défend ;
  - troupe → général : `round(réussites × puissance × 100 / (100 + armure × 20))`, identique à pleine vitalité et à 1 ;
  - l'armure d'un général ne s'use pas ; une troupe perd 1 à chaque attaque subie, l'attaquant 1 s'il reçoit des dégâts ;
  - `defends = false` ou tir : aucun dégât rendu, aucune division par deux ;
  - duel : `duel.loserId` est mort, le vainqueur vivant, sur 50 graines.
- [ ] **Step 2:** échec constaté.
- [ ] **Step 3:** implémentation. « Encaisser » est supprimé. Le duel alterne les coups, attaquant d'abord, jusqu'à 0 de vitalité. L'ancien mode appelle `defends = (choix !== 'rien')`.
- [ ] **Step 4:** tests réussis, puis commit.

### Task 3: Initiative, engagement et chronologie

**Files:**
- Create: `game/rules/initiative.js`, `game/rules/engagement.js`, `game/rules/timeline.js`
- Modify: `game/GameRoom.js` (`_initUnitSpeedForTurn`)
- Test: `tests/initiative.test.js`, `tests/engagement.test.js`

**Interfaces:**
- Produces:
  - `rollInitiative(room) -> [{ unitId, base: number|null, dist: number|null, d20, score }]`, trié ; `base` = Stratégie − distance, `null` si le général est mort ;
  - `engage(a, b)`, `release(a, b)`, `disengage(room, u)` (retire 20 de moral si engagée, coupe tous les liens), `isEngaged(u)`, `prune(room)` ; état dans `unit.engagedWith: string[]` ;
  - `createTimeline(room) -> { tick(), send(id, ev), sendSeen(u, ev), refreshSight(moved), sees(id, u), finish() }`, repris de l'actuel `resolve.js`.

- [ ] **Step 1: tests** : score = Stratégie − distance + d20 (négatif possible) ; général à distance 0 ; dé seul si le général est mort ; les cinq départages, un test chacun, dans l'ordre de la spec ; même graine, même ordre ; `engagedWith` symétrique, conservé par `serialize`/`deserialize`, retiré par `prune` si l'autre est mort ou n'est plus au contact ; vitesse −1 si engagée, jamais sous 1.
- [ ] **Step 2:** échec constaté. **Step 3:** implémentation. **Step 4:** tests réussis, puis commit.

### Task 4: Ordres et boucle de résolution

**Files:**
- Modify: `game/rules/resolve.js` (réécriture), `game/turns/simultaneous.js`
- Test: `tests/resolution.test.js` ; remplacer dans `tests/simultaneous.test.js` et `tests/combatFixes.test.js` les tests des règles supprimées (rencontre, croisement, zone de contrôle, tir de réaction, embuscade, bonus de charge)

**Interfaces:**
- Consumes: tâches 2 et 3.
- Produces: `resolveTurn(room, ordersByPlayer, seed)`, même retour qu'aujourd'hui. Nouveaux événements : `initiative { rolls: [{ u, base, dist, d20, score }] }`, `activate { u }`, `engage { u, with }`, `release { u, with }`, `morale { u, d, why: 'stance'|'disengage' }`, `breakthrough { u, target, d20, ok }`. Types de combat : `melee | ranged | charge | riposte | duel`.

- [ ] **Step 1: tests des ordres** : posture sans coût de vitesse ; attaque refusée si la posture au moment d'attaquer est Riposte ou Défense au combat, acceptée si l'ordre en change avant ; type `charge` refusé.
- [ ] **Step 2: tests de la boucle** : les unités jouent dans l'ordre d'initiative ; posture −10 moral à l'étape prévue, Repos gratuit ; une unité attaquée ne peut plus bouger mais peut se tourner, changer de posture et attaquer sa cible prévue à portée ; un seul test d'attaque et un seul de défense par tour ; un tir ne consomme pas la défense et ne bloque pas ; les capacités partent au tour d'initiative ; unité morte ou en fuite avant son tour : ordres ignorés ; général tué : plus aucune activation.
- [ ] **Step 3:** échec constaté.
- [ ] **Step 4: implémentation.** Ordre d'une activation : fuite éventuelle, capacité, posture de départ, déplacement (avec postures d'étape), attaque, orientation, retour Charge → Combat si aucune case parcourue. La récupération (`_applyTurnRegen`) passe de `beginRound` à la fin de `resolve`, avant le calcul des vitesses ; à 1 de moral ou plus, `isFleeing` redevient faux, sauf troupes sans général.
- [ ] **Step 5:** tests réussis, puis commit.

### Task 5: Cas particuliers 1 à 9 et 11 à 13

**Files:**
- Create: `game/rules/pathing.js`
- Modify: `game/rules/resolve.js`
- Test: `tests/casParticuliers.test.js`

**Interfaces:**
- Produces: `bestStrikeHex(room, u, target, budget) -> { path } | null` (dos, flanc, hauteur, terrain, distance) ; `approach(room, u, q, r, budget) -> path` ; `detour(room, u, dest, budget) -> path | null`.

- [ ] **Step 1: un test par règle**, nommé `cas N : …` :
  - 1 : Marche → ancienne case, sans attaque ; Combat et Charge → attaque de dos si possible ; trop loin → approche ; perdue de vue → dernière case connue, puis attaque si redécouverte ; Défenses et Repos → immobile ; points de passage et leurs postures suivis d'abord ;
  - 2 : traverse un allié ; destination occupée ou vitesse épuisée → dernière case libre ;
  - 3 : Marche et Riposte s'arrêtent devant ; Combat contourne ; Charge réussie traverse, garde son attaque et ôte à D sa défense, pas ses actions ; Charge ratée → engagés ; dégâts des deux côtés dans les deux cas ; Défenses et Repos ne partent pas ;
  - 4 : passage libre ; Riposte arrête et frappe une seule fois par tour ; A garde son orientation ; A attaque la première si sa première case de contact est sa case d'attaque ;
  - 5 : ennemi caché révélé, puis cas 3, ou cas 4 en Riposte ; Défenses et Repos s'arrêtent devant ;
  - 6 : deux combats, B se tourne vers A ;
  - 7 : pas de défense contre C ; B se tourne à son tour ; A libérée, sans −1 vitesse ni coût ;
  - 8 : tir si visible et à portée ; sinon cas 1 ;
  - 9 : tir normal dans une mêlée ;
  - 11 : +1 puissance par case, plafond +5, remis à zéro après la percée ; retour en Combat sans coût ;
  - 12 : attaquer une autre unité coûte 20 ; 13 : attaquer la même ne coûte rien.
- [ ] **Step 2: tests de robustesse** : unité encerclée en Combat → reste sur place ; marche sur plusieurs tours arrêtée par une Riposte → annulée.
- [ ] **Step 3:** échec constaté. **Step 4:** implémentation. **Step 5:** tests réussis, puis commit.

### Task 6: Fuite et ralliement (cas 10)

**Files:**
- Create: `game/rules/flight.js`
- Modify: `game/rules/resolve.js`, `game/GameRoom.js` (`motivateUnit` : ralliement à 1 de moral)
- Test: `tests/fuite.test.js`

**Interfaces:**
- Produces: `rallyScore(room, u) -> number` ; `fleePath(room, u, budget) -> path`.

- [ ] **Step 1: tests** : fuit à son initiative ; passe en Marche (−10, une seule fois) ; va vers la case atteignable la plus loin de tout ennemi, en contournant ; bloquée, elle paie 20 ; ne sort jamais de la carte ; encerclée, reste sur place ; score +10 / −10 au contact, ±1 à 10 cases, 0 au-delà ; score positif → Repos gratuit, continue de s'éloigner ; moral 0 → encore en fuite, moral 1 → contrôlable ; troupes sans général : fuient, jamais rendues au joueur.
- [ ] **Step 2:** échec constaté. **Step 3:** implémentation. **Step 4:** tests réussis, puis commit.

### Task 7: IA

**Files:**
- Modify: `game/bots/simultaneous.js`, `game/bots/tactics.js` (contacts sans zone de contrôle), `game/bots/battle.js`
- Test: `tests/bots.test.js`

- [ ] **Step 1: tests** : 10 parties IA contre IA (graines fixes) se terminent sans erreur ni ordre refusé ; jamais d'attaque planifiée en Riposte ou Défense au combat ; pas de changement de posture volontaire qui ferait passer le moral sous 0.
- [ ] **Step 2: implémentation** : échange estimé avec une riposte entière, sauf défense déjà épuisée par une attaque alliée planifiée ; élan selon les cases ; coût en moral des postures et du désengagement ; Riposte pour tenir un poste ou un passage.
- [ ] **Step 3:** diagnostiquer l'échec déjà présent de `tests/bots.test.js:223` et le corriger si la cause est dans ce périmètre. **Step 4:** commit.

### Task 8: Client, planification et textes

**Files:**
- Modify: `public/js/simultaneous.js`, `public/js/game.js`, `public/js/hud/battleHud.js`, `public/js/hud/attackTip.js`, `public/js/hud/combatSplash.js`, `public/js/lobby.js`, `public/index.html`, `public/js/map3d/units3d.js`, `public/js/map3d/gameView.js`, `game/turns/index.js`, `game/protocol.js`
- Test: `tests/protocol.test.js`

- [ ] **Step 1: test protocole** : `maps_list.modes` ne contient que `simultaneous` ; `set_mode` refuse `sequential` ; `create_room` avec `mode: 'sequential'` crée une salle `simultaneous`.
- [ ] **Step 2: planification** : 7 postures (touches 1 à 7) ; plus de coût de vitesse, « −10 moral » affiché, « gratuit » pour Repos ; outil Charge retiré ; attaque grisée en Riposte et Défense au combat ; « −20 moral » affiché en quittant un contact ; formation 3D de Riposte reprise de Défense de combat.
- [ ] **Step 3: textes** : « Hommes » pour les troupes, « Vitalité » pour les généraux ; Puissance et Intimidation retirées des fiches de généraux ; « Encaisser » retiré ; mode retiré du salon et du solo ; règles de l'accueil réécrites. `grep -rniE "encaisser|vitalité" public` ne laisse que les généraux et l'ancien mode.
- [ ] **Step 4:** commit.

### Task 9: Client, relecture de la résolution

**Files:**
- Create: `public/js/map3d/initiativeLines.js`
- Modify: `public/js/simultaneous.js`, `public/js/map3d/gameView.js`, `public/js/rules.js` (`playback`), `game/rules/resolve.js` (durées)
- Test: `tests/hiddenCombatDuration.test.js`

- [ ] **Step 1: test** : les ticks sans événement visible sont retirés de la vue de chaque joueur ; sa durée ne dépend que de ce qu'il voit.
- [ ] **Step 2: durées** : `{ tickMs: 350, combatMs: 1300, initiativeMs: 2500, minMs: 1500 }`. Les unités jouent l'une après l'autre : un pas plus court évite une relecture trop longue.
- [ ] **Step 3: initiative** : un trait du général vers chacune de ses unités, avec « Stratégie − distance », puis le dé qui s'ajoute, puis le total.
- [ ] **Step 4: action** : unité active mise en évidence ; animation de combat maintenue entre unités engagées jusqu'à la résolution suivante ; messages de percée, Riposte et désengagement.
- [ ] **Step 5:** commit.

### Task 10: Vérification et documentation

**Files:**
- Modify: `docs/regles.md`, `docs/postures-et-combat.md`, `docs/mode-simultane.md`, `docs/architecture.md`, `docs/refonte-tour.md`, `TODO.txt`

- [ ] **Step 1:** suite complète en deux moitiés parallèles : aucun nouvel échec.
- [ ] **Step 2:** simulation IA contre IA avant/après : durée des parties, équilibre entre généraux, part de duels. Rapporter les chiffres sans rééquilibrer.
- [ ] **Step 3:** redémarrer le serveur, jouer deux tours en solo dans le navigateur : ordres, initiative, combat, Riposte, relecture, zéro erreur console. Puis `npm run test:visual`.
- [ ] **Step 4:** documentation alignée sur les nouvelles règles, puis commit et push.

## Hors de ce plan

- **Phase de duel jouable** : la liste d'actions reste à concevoir.
- **Tutoriel** : il tourne dans l'ancien mode et enseigne l'ancien déroulé. Il reste accessible et jouable, mais il est à réécrire ensuite.
- **Bonus propres aux unités** et rééquilibrage.
- **Déploiement AWS.**
