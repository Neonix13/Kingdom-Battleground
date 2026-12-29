# Postures et combat — ce qui se passe quand une unité en attaque une autre

Référence tirée du code : `GameRoom._resolveCombat`, `_applyCombat` et `_resolveDuel`. Les valeurs viennent de `data/balance/stances.json` (éditables dans `/admin/balance.html`) et de `RULES.combat`, `RULES.turn` et `RULES.night` dans `public/js/rules.js`. Le moment où ces combats ont lieu est décrit dans [mode-simultane.md](mode-simultane.md).

## 1. Qui se défend

Le défenseur n'a pas de choix : il fait un **test de défense**, qui inflige des dégâts à l'attaquant, quelle que soit sa posture. Il n'en fait pas :

- s'il s'est déjà défendu ce tour ;
- contre un **tir** (il garde son test pour plus tard).

Un tireur au contact de sa cible livre une mêlée normale. L'option « Encaisser » n'existe plus.

| Posture | Ce qu'elle change pendant le tour |
|---|---|
| **Marche** | rapide mais fragile |
| **Combat** | neutre (tout à 0) ; contourne et poursuit |
| **Charge** | élan : +1 puissance par case parcourue (maximum +5) ; percée à travers un ennemi ; repasse en Combat si elle n'a pas bougé |
| **Repos** | récupère ; y passer est gratuit |
| **Défense de combat** | **ne peut pas attaquer** ; seul le dos est faible |
| **Défense à distance** (Éparse) | forte esquive au tir ; les archers peuvent tirer |
| **Riposte** | **ne peut pas attaquer** ; frappe la première unité ennemie qui arrive à son contact ; mêmes chiffres que Combat |

Changer de posture coûte 10 de moral et aucune vitesse. Les généraux n'ont pas de posture.

## 2. Modificateurs des postures (`stances.json`)

Colonne `cac` à une distance de 1, colonne `tir` à partir de 2. La Riposte a les chiffres de Combat.

| Champ (cac / tir) | Marche | Combat, Riposte | Charge | Repos | Déf. combat | Déf. distance | S'applique à… |
|---|---|---|---|---|---|---|---|
| Vitesse | +1 | 0 | +2 | −1 | −1 | 0 | début du tour suivant (vitesse ≥ 1) |
| Attaque | −1 / −2 | 0 | **+3** / −2 | −2 / −2 | −2 / −1 | −3 / 0 | l'attaquant |
| Puissance | 0 / −1 | 0 | +1 / −1 | −2 / −1 | −1 / 0 | −2 / 0 | dégâts de l'attaque **et** de la défense |
| Intimidation | +1 / 0 | 0 | +2 / −1 | −2 / −1 | 0 / +1 | −2 / −1 | moral infligé en attaque et en défense |
| Précision | 0 / −2 | 0 | +2 / −2 | −1 / −1 | 0 / −2 | −2 / −1 | attaquant : retranchée de la défense adverse |
| Défense | −2 / −1 | 0 | −1 / −2 | −2 / −2 | **+3** / −2 | −2 / 0 | test de défense |
| Esquive | 0 / +2 | 0 | +1 / +3 | 0 / −2 | +1 / −1 | +2 / **+4** | défenseur : retranchée de l'attaque adverse |
| Courage | −1 / −1 | 0 | +1 / +1 | −1 / −1 | +1 / −1 | −1 / +1 | retranché de l'intimidation adverse |
| Armure | −1 | 0 | 0 | 0 | +1 | 0 | les deux camps |
| Armure / tour | 0 | 0 | 0 | +1 | 0 | 0 | récupération |
| Moral / tour | 0 | 0 | **−10** | +10 | 0 | 0 | récupération |
| Hommes / tour | 0 | 0 | 0 | +5 | 0 | 0 | récupération |
| Bonus de nuit / tour | — | — | — | +20 moral, +5 hommes | +5 moral | — | `RULES.night.restStances` |

## 3. Angle d'attaque (`RULES.combat.angleMods`)

Direction d'où vient l'attaquant par rapport à l'orientation du défenseur, dans la table de la posture du défenseur. 0 contre un général.

| Posture du défenseur | face | avant-flanc | arrière-flanc | dos |
|---|---|---|---|---|
| Marche | 0 | 2 | 2 | 4 |
| Combat, Riposte | 0 | 0 | 2 | 4 |
| Charge | 2 | 2 | 4 | 4 |
| Repos | 0 | 2 | 4 | 4 |
| Défense de combat | 0 | 0 | 0 | 4 |
| Défense à distance | 0 | 2 | 4 | 4 |

L'angle s'ajoute à l'attaque, à la puissance et à l'intimidation de l'attaquant, et se retire de l'armure du défenseur. Pour le test de défense, il se retire aussi de sa défense, de sa puissance et de son intimidation, et s'ajoute à l'armure de l'attaquant.

Le défenseur **ne se tourne pas** quand il est attaqué, mais à son propre tour d'initiative : un second attaquant peut donc profiter de son flanc ou de son dos.

## 4. Troupes

Un **Go** = 5 hommes (arrondi à l'inférieur, au moins 1). Chaque Go lance un D20.

- **Attaque effective** = attaque + posture + terrain + segment − esquive adverse + différence de hauteur + angle + nuit (−2 au contact, −3 au tir). Chaque D20 ≤ attaque effective est une réussite.
- **Part des dégâts qui passe** = 100 ÷ (100 + armure effective × Go de la cible).
- **Hommes tués** = réussites × (puissance + effets + posture + terrain + segment + lanciers + angle + élan) × part.
- **Moral perdu** = réussites × (intimidation + posture + terrain + segment − courage adverse + angle).
- **Défense effective** = défense + posture + terrain + segment − précision adverse − hauteur − angle ; mêmes calculs de dégâts et de moral contre l'attaquant.
- **Usure** (troupes seulement) : −1 armure pour la cible à chaque attaque subie, −1 pour l'attaquant s'il perd des hommes.
- **Moral sous 0** : l'unité fuit à son tour d'initiative.

## 5. Généraux

Cinq stats : **Vitalité, Armure, Force, Stratégie, Charisme** (`data/balance/generals.json`). Un général lance un seul D20, touche toujours et ne frappe qu'une unité. Même calcul en attaque et en défense :

- hommes tués = Force × (Force + D20) ÷ 2 × 100 ÷ (100 + armure de la cible × ses Go) ;
- moral perdu = Charisme × (Charisme + D20) ÷ 2, sans effet de l'armure.

Son armure compte toujours pour 20 Go, blessé ou non, et ne s'use pas. Posture, angle, terrain et bonus de puissance de l'armée ne changent pas ses coups.

**Duel** : un général qui attaque un autre général au contact déclenche un duel **à mort**, automatique. Ils frappent chacun leur tour, l'attaquant d'abord, avec le calcul ci-dessus, jusqu'à la mort de l'un. Les unités du vainqueur à 5 cases ou moins gagnent 10 % de leur moral maximum.

**Mort d'un général** : son joueur est éliminé. Ses troupes perdent leur moral maximum et fuient, avec leur dé seul à l'initiative. Un autre général peut les rallier en les motivant.

## 6. Cas particuliers des unités

| Unité | Règle |
|---|---|
| **Lanciers** | +6 puissance contre Chevaux et Chars, en attaque et en défense ; +20 armure contre les tirs |
| **Phalange** | +20 armure contre les tirs |
| **Soldats** | après **leur** attaque, une cible sous 10 % de ses hommes est exécutée (jamais un général) |
| **Cavalier lourd** | 50 % du moral qu'il inflige frappe aussi les ennemis adjacents à sa cible (pas les généraux) |
| **Cavalier léger** | ne repart pas après sa frappe |
| **Char** | combat normalement ; ne traverse un ennemi que par la percée de la Charge |

La révision des bonus propres aux unités reste à faire (questions ouvertes de [refonte-tour.md](refonte-tour.md)).
