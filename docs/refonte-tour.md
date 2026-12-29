# Refonte du tour et de l'attaque

Document construit au fil des indications de l'auteur du jeu. Il remplace, pour cette refonte, tout ce qui est décrit dans `regles.md`, `postures-et-combat.md` et `mode-simultane.md`.

## État (30/12/2026)

Règles en place dans le jeu, sauf la **phase de duel jouable** (le duel est automatique, à mort) et la révision des **bonus propres aux unités**. Ce que fait le code : [mode-simultane.md](mode-simultane.md) et [postures-et-combat.md](postures-et-combat.md).

Décidé avec l'auteur : la Riposte a les chiffres et les angles de Combat ; un général mort élimine son joueur, et ses troupes fuient avec leur dé seul ; le mode Tour par tour n'est plus proposé.

Interprétations retenues là où le texte ne tranche pas :

1. Un tireur ne tire que sur ordre (plus de tir de réaction).
2. Plus d'ordre « Charge » : on charge en attaquant en posture Charge ; l'élan ne vaut qu'en Charge.
3. Un général se comporte comme une unité en Combat dans les cas 1, 3 et 5.
4. Les 10 et 20 de moral se paient toujours, même si le moral passe sous 0.
5. Quitter plusieurs ennemis à la fois coûte 20 de moral une seule fois.
6. Une unité en fuite ne sort plus de la carte.
7. Percée sans case libre derrière l'ennemi : pas de test, l'unité s'arrête devant.
8. Un défenseur se tourne à son tour d'initiative, vers son dernier attaquant s'il n'a ni attaque ni orientation prévue.
9. Chaque joueur ne voit que l'initiative de ses unités.

## Vocabulaire

- Pour les troupes, la stat « Vitalité » s'appelle désormais **Hommes**, partout dans le jeu.
- Pour les généraux, elle reste **Vitalité** : un général est seul, il n'a pas de garde personnelle.
- **Go** : 5 hommes forment 1 Go. C'est le Go qui attaque : chaque Go lance un D20 (on arrondit à l'inférieur, au moins 1 Go).

## Déroulé d'un tour

Un tour se compose de deux parties principales, dans cet ordre :

1. **Le commandement**
2. **La résolution**

### 1. Le commandement

**0. Déploiement** (seulement au premier tour)
Choix des positions des unités et de leurs postures.

**1. Calcul de la vitesse**
Vitesse de base + posture, −1 la nuit, au moins 1. C'est le budget du tour pour les déplacements.

**Changement de posture**
Il ne coûte pas de vitesse : il coûte 10 de moral à l'unité. Exception : passer en posture Repos ne coûte jamais de moral. Pendant la planification, le joueur choisit à quel moment de l'action de l'unité le changement a lieu : au début, à la fin, ou à une étape de son déplacement. Il prend effet à ce moment-là, pendant le tour d'action de l'unité.

**2. Planification secrète**
Rien ne change de ce côté-là : on peut planifier ses déplacements, ses attaques et ses postures futures.

### 2. La résolution

**1. Initiative**
Chaque unité obtient un score : Stratégie de son général moins sa distance en cases avec lui (cette valeur peut être négative), plus un D20 qu'elle tire. Le résultat est son score d'initiative. Seuls les généraux ont de la Stratégie.
- Le général lui-même est à une distance de 0 : son score vaut Stratégie + dé.
- Si le général de l'unité est mort, l'unité ne prend que son dé.

Le plus gros score agit en premier.

En cas d'égalité, on départage avec le premier critère ; s'il est encore égal, le suivant, et ainsi de suite :
1. l'unité la plus proche de son général (une unité dont le général est mort passe après les autres) ;
2. l'unité avec le plus gros résultat au dé ;
3. l'unité avec le plus de moral ;
4. l'unité avec le plus d'hommes (de Vitalité pour un général) ;
5. au hasard.

Animation pendant cette phase : un trait part du général vers chacune de ses unités et montre le score de Stratégie moins la distance avec le général, qui s'additionne avec le dé de l'unité.

**2. Action**
On joue chaque unité dans l'ordre d'initiative. Quand vient son tour, l'unité fait ses actions dans l'ordre désigné par le joueur pendant la planification. Les cas particuliers seront décrits plus tard.

Actions possibles :
- déplacement ;
- attaque ;
- changement de posture.

Quand une unité en attaque une autre au corps à corps, les déplacements des deux unités sont bloqués. Les deux unités entrent en animation de combat jusqu'à la prochaine phase de résolution.

- L'attaque dure un tour complet : chaque unité ne peut attaquer qu'une fois par tour.
- Chaque unité ne fait qu'un test d'attaque et un test de défense par tour.
- Vocabulaire : « défense » = le test de défense, qui inflige des dégâts à l'attaquant. « Riposte » désigne uniquement la posture.
- Le défenseur se défend, même s'il avait déjà agi plus tôt dans le tour : son test de défense inflige des dégâts à l'attaquant, quelle que soit sa posture.
- Quand arrive son tour d'initiative, le défenseur bloqué ne peut pas bouger, mais il peut :
  - se tourner ;
  - changer de posture ;
  - attaquer l'unité qu'il avait prévu d'attaquer ce tour, si la portée le permet (au contact pour les unités de corps à corps, à distance pour les archers), et s'il n'a pas déjà attaqué ce tour.
- Au tour suivant, les deux unités commencent engagées, avec 1 point de vitesse en moins. Se désengager (quitter le contact) coûte 20 de moral.
- Une unité en posture Riposte ou Défense au combat ne peut pas attaquer (ni au corps à corps, ni en tirant). En Éparse (Défense à distance), les archers peuvent tirer.
- Les tirs n'arrêtent pas les actions des unités visées.
- Une unité qui se fait tirer dessus ne fait pas de test de défense (elle garde donc son test de défense du tour).
- Les généraux sont soumis aux mêmes règles que les autres unités, y compris un seul test de défense par tour, même contre plusieurs attaquants.

**Capacités**
- Les capacités du général s'utilisent à son tour d'initiative.
- Les capacités d'une unité s'utilisent au tour d'initiative de l'unité elle-même.

Les unités en fuite ont aussi un score d'initiative et fuient à leur tour, selon ce score.

**3. Récupération**
Chaque unité regagne moral, hommes (Vitalité pour un général) et armure selon sa posture, son terrain et l'heure (nuit).

## Cas particuliers de l'action

### Cas 1 : la cible est partie avant que l'attaquant joue

A a l'ordre d'attaquer B. B joue avant A et s'éloigne. Ce que fait A dépend de sa posture :

- **Marche** : A va sur la case où était B.
- **Combat / Charge** :
  - si B est toujours visible, A attaque directement B en se plaçant sur la case qui lui donne le plus d'avantage. Ordre des avantages : dos de la cible, puis flanc, puis hauteur, puis terrain, puis la case la plus proche ;
  - si B est visible mais trop loin pour la vitesse de A, A s'approche au plus près sans attaquer ;
  - si B n'est plus visible, A se déplace vers le dernier endroit connu de B. Si B est découverte pendant le trajet, A change de route pour aller l'attaquer.
- **Défense au combat, Éparse (Défense à distance) et Repos** : A ne bouge plus et reste sur place.

**Points de passage** : si le joueur a donné des points de passage (avec Shift) avant l'attaque, A passe d'abord par ces points avant d'appliquer les règles ci-dessus. Pareil pour les changements de posture prévus sur le trajet : ils ont lieu là où le joueur les a placés.

### Cas 2 : un allié se trouve sur le chemin

L'unité traverse ses alliés sans s'arrêter dessus, que l'allié ait déjà joué ou non. Cela vaut pour toutes les postures, y compris Riposte (une unité en Riposte peut se déplacer).

Une unité ne s'arrête jamais sur un allié. Si la case où elle devrait s'arrêter est occupée par un allié, elle s'arrête sur la dernière case libre de son trajet. Cela vaut :
- quand la destination est occupée par un allié immobile ;
- quand la destination est occupée par un allié qui partira plus tard dans le tour (l'unité n'attend pas) ;
- quand sa vitesse s'épuise sur la case d'un allié.

### Cas 3 : un ennemi visible se trouve sur le chemin

A doit passer par la case d'une unité ennemie D, visible. Ce que fait A dépend de sa posture :

- **Marche** : A s'arrête devant D.
- **Combat** : A trouve un moyen de contourner D pour attaquer B, ou à défaut s'en rapproche le plus possible.
- **Charge** : A tente de traverser D avec un test d'attaque : elle lance un D20, et si le résultat est inférieur ou égal à sa stat d'attaque, la percée est réussie.
  - Réussite : A passe au travers de D et poursuit son chemin vers B, qu'elle attaque si B est à portée. Le choc contre D ne compte pas comme l'attaque du tour : A garde son attaque contre B.
  - Échec : A est stoppée par D. A et D restent bloquées en combat jusqu'à la résolution suivante, comme après une attaque au corps à corps.
  - Dans les deux cas, A fait ses tests d'attaque et D ses tests de défense : les deux unités s'infligent des dégâts.
  - La charge est une exception à la règle « un test d'attaque par tour » : la percée ne compte pas, A garde son attaque contre B.
  - Les unités frappées sur le chemin de la charge perdent leur test de défense pour ce tour, mais peuvent encore faire leurs actions prévues.
- **Défense au combat, Défense à distance et Repos** : le déplacement est annulé, A reste sur sa case de départ.
- **Riposte** : A s'arrête devant D.

### Cas 4 : passer à côté d'un ennemi

Pas de zone de contrôle : une unité passe librement à côté d'un ennemi, sans être arrêtée et sans réaction de l'ennemi.

**Exception, ennemi en Riposte** : si l'unité ennemie F est en posture Riposte, A s'arrête dès qu'elle arrive au contact de F et subit une attaque de F.
- A se défend : les deux unités s'infligent des dégâts.
- A et F restent ensuite bloquées en combat jusqu'à la résolution suivante.
- F n'attaque ainsi qu'une seule fois par tour : la première unité ennemie qui arrive à son contact.
- A a utilisé son test de défense contre F : si elle est attaquée plus tard dans le tour, elle ne pourra plus se défendre.
- Si A arrivait au contact de F justement pour l'attaquer, c'est A qui attaque F, à condition que la première case de contact soit celle d'où A attaque.
- Si A essaie de contourner F pour l'attaquer de flanc ou de dos, F arrête A sur sa première case de contact, et c'est F qui attaque A. F se tourne vers A pour l'attaquer ; A garde l'orientation qu'elle avait en se déplaçant, et peut donc être attaquée par le flanc.

### Cas 5 : un ennemi caché sur le chemin

Le trajet de A passe par la case d'une unité ennemie F cachée. Rien de particulier ne se passe, sauf si F est en posture Riposte.
Quand A découvre F, F est révélée. F est alors un ennemi visible sur le chemin : on applique le cas 3, selon la posture de A.
- **Marche, Riposte** : A s'arrête devant F.
- **Combat** : A contourne F pour atteindre sa cible.
- **Charge** : A tente la percée à travers F (D20 ≤ attaque), avec des dégâts dans les deux sens.
- **Défense au combat, Éparse, Repos** : A a déjà avancé et ne revient pas en arrière ; elle s'arrête là où elle est, devant F.

Si F est en Riposte, on applique la règle du cas 4 (A stoppée au premier contact, F attaque, combat bloqué), sans avantage de surprise.

### Cas 6 : deux unités qui s'attaquent l'une l'autre

A doit attaquer B et B doit attaquer A. A joue en premier : elle attaque B, qui se défend (premier combat).
Quand vient le tour de B, un deuxième combat a lieu, où B attaque A. Avant d'attaquer, sans se déplacer, B prend la posture qu'elle avait prévue sur son trajet (si elle en avait prévu une) et se tourne face à A.

### Cas 7 : une unité déjà engagée est attaquée par une deuxième unité

A attaque B (B fait son test de défense). Plus tard, C attaque aussi B. B a déjà fait son test de défense du tour : elle ne peut pas en refaire un contre C. C fait son test d'attaque contre B, et B n'inflige aucun dégât à C. C est aussi bloquée au contact de B jusqu'à la résolution suivante.
B se tourne vers C à son propre tour d'initiative (pas au moment de l'attaque de C : si C joue avant B, C profite du flanc ou du dos de B). En se tournant vers C, B désengage A : A n'a pas de malus de déplacement au tour suivant (ni −1 de vitesse, ni 20 de moral pour se désengager).

### Cas 8 : la cible d'un archer a bougé

L'archer A doit tirer sur B. B joue avant A et se déplace.
- B toujours visible et à portée : A tire.
- B visible mais hors de portée : on applique le cas 1, selon la posture de A (en Combat / Charge, A se rapproche jusqu'à avoir B à portée, puis tire).
- B n'est plus visible : on applique aussi le cas 1.

### Cas 9 : tirer sur une unité engagée au corps à corps

L'archer tire normalement, pour l'instant (pas de risque de toucher un allié, pas de malus).

### Cas 10 : une unité en fuite

Quand son moral passe sous zéro, l'unité fuit à son tour d'initiative. Elle passe d'abord en posture Marche (ce qui coûte les 10 de moral habituels), puis va sur la meilleure case, la plus loin de tout ennemi, parmi celles qu'elle peut atteindre avec sa vitesse. Si un ennemi est sur sa route, elle le contourne. Si elle est bloquée en combat, elle paie le désengagement (20 de moral) et fuit.

**Ralliement**
Au début de son tour d'initiative, on attribue un score à la case où se trouve l'unité en fuite, en regardant les unités à 10 cases ou moins :
- chaque unité alliée compte +10 si elle est adjacente, +9 à 2 cases, +8 à 3 cases, et ainsi de suite ;
- chaque unité ennemie compte −10 si elle est adjacente, −9 à 2 cases, −8 à 3 cases, et ainsi de suite.

On additionne le tout. Si le total est positif, l'unité passe en posture Repos (elle regagne donc du moral à la fin de chaque tour), mais elle continue de se déplacer vers la meilleure case libre, la plus loin de tout ennemi.

Quand son moral repasse à 1 ou plus, l'unité redevient contrôlable par le joueur.

### Cas 11 : la charge

Une unité en Charge qui n'a pas changé de case à la fin de son tour repasse en posture Combat, sans perdre de moral. Cette règle ne concerne que la Charge.

Le bonus d'élan actuel (+2 attaque et +3 puissance au premier choc après au moins 2 cases ; −2 attaque contre des lanciers ; annulé contre la Défense au combat) est supprimé. Nouveau fonctionnement : +1 de puissance pour chaque case parcourue avant chaque attaque (maximum +5). Le compte repart de zéro après chaque attaque (par exemple après une percée).

### Cas 12 : une unité engagée qui veut attaquer une autre unité

Au tour suivant, une unité engagée peut attaquer une autre unité que celle avec laquelle elle est bloquée : elle se désengage (et en paie le prix), change de posture si elle le veut et le peut, se tourne, puis attaque.

### Cas 13 : une unité déjà au contact de sa cible

Si l'unité est engagée avec l'unité qu'elle veut attaquer à nouveau, elle ne se désengage pas et ne paie rien. Elle peut quand même se tourner et changer de posture avant d'attaquer.

## Attaque et combat

Système d'angle conservé tel quel pour l'instant : bonus de flanc et de dos selon la posture du défenseur, ajouté au toucher, à la puissance et à l'intimidation de l'attaquant, et retiré de l'armure du défenseur. Les généraux n'y sont pas soumis.

L'option « encaisser » (dégâts reçus divisés par 2, coups rendus divisés par 2) est supprimée. Le défenseur n'a plus de choix : il fait son test de défense, sauf s'il l'a déjà utilisé ce tour ou s'il est visé par un tir.

Calcul (conservé pour l'instant) :
- chaque Go lance un D20 ;
- l'armure du défenseur est multipliée par son nombre de Go ;
- usure de l'armure (troupes seulement) : le défenseur perd 1 point d'armure à chaque attaque subie, l'attaquant 1 point s'il reçoit des dégâts ;
- une unité fuit quand son moral passe sous 0, et redevient contrôlable à 1 ou plus.

_À compléter._

### Attaque et défense des généraux

Un général n'a que cinq stats : Vitalité, Armure, Force, Stratégie et Charisme. La Puissance et l'Intimidation sont supprimées. Il lance un seul D20 par coup, touche toujours, et ne frappe qu'une unité à la fois. Même calcul quand il attaque et quand il se défend :

- hommes tués = Force × (Force + D20) ÷ 2 × 100 ÷ (100 + armure de la cible × ses Go) ;
- moral perdu = Charisme × (Charisme + D20) ÷ 2, sans effet de l'armure.

**Armure d'un général** : elle protège toujours autant, qu'il soit blessé ou non, et ne s'use pas. Les troupes qui le frappent font dégâts × 100 ÷ (100 + armure du général × 20).

**Duel** : un duel entre deux généraux est à mort. Il met la partie en pause et ouvre une phase de jeu à part, en mode jeu de combat ; la bataille reprend une fois le duel terminé.

- **Vue** : de côté, façon Street Fighter (les deux généraux face à face).
- **Déroulé** : au tour par tour, chaque joueur choisit son action en secret à chaque échange, puis on révèle et on résout.
- **Stats** : les mêmes (Vitalité, Armure, Force, Stratégie, Charisme). Chaque général commence le duel avec la Vitalité qui lui reste dans la bataille.
- **Joueurs** : contre l’ordinateur, l’IA dirige le général adverse. En multijoueur, les deux joueurs concernés jouent le duel, les autres regardent.
- **Exigence** : un système riche (pas un simple pierre-feuille-ciseaux), qui donne un vrai avantage aux généraux qui ont le plus de Force.
- **Pas de système d’endurance.**
- **À cheval puis à pied** : le duel commence à cheval et se termine au sol. On passe au sol en étant **désarçonné** par un coup assez fort ; le plus fort désarçonne plus facilement. Quand l’un tombe, l’autre **choisit** : rester en selle (il garde l’avantage de la hauteur, mais peut encore être désarçonné) ou descendre pour finir à pied.
- **Enchaînement** : chaque coup a un impact sur le suivant. Par exemple, une parade réussie donne plus de chances de réussir son attaque à l’échange suivant.
- **Corde d’ascendant** : une corde montre qui domine le duel. L’ascendant donne un bonus en parade et en attaque. Si la corde penche fortement d’un côté, le dominant déclenche un **coup de grâce** (par exemple une décapitation) qui termine le duel.

| Général | Vitalité | Armure | Force | Stratégie | Charisme |
|---|---|---|---|---|---|
| Mou Bu | 670 | 14 | 15 | 11 | 14 |
| Gai Mou | 670 | 14 | 15 | 10 | 15 |
| Shi Ba Shou | 670 | 15 | 14 | 13 | 13 |
| Ren Pa | 620 | 13 | 14 | 12 | 14 |
| Ou Ki | 550 | 13 | 13 | 13 | 14 |
| Ou Sen | 550 | 12 | 12 | 15 | 13 |
| Ri Boku | 440 | 11 | 12 | 16 | 12 |
| Kei Sha | 440 | 12 | 12 | 15 | 13 |
| Kan Ki | 440 | 11 | 11 | 15 | 14 |
| Go Kei | 290 | 12 | 11 | 15 | 14 |
| Go Hou Mei | 120 | 10 | 10 | 17 | 13 |

## Questions ouvertes

- **Bonus propres aux unités** (lanciers, phalange, etc.) : à revoir pour toutes les unités, plus tard.
- **Phase de duel** : liste des actions possibles, comment elles se battent entre elles, et comment chaque stat intervient.
