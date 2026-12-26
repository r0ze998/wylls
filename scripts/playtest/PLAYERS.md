# The Claude players

A Claude player is one fresh agent that plays one whole match in the seat (`seat.mjs`), knowing nothing but what the
screen tells it. It gets the brief below with its character, its seat and its seed filled in, and nothing else. Its game
file holds every call it made, so its match can be played again; its notes and answers are its own words.

What such a player can and cannot show: it reads everything and forgets nothing, so a place where it is stuck is a place
where a person is stuck too, but not the other way round; and what it calls fun is a guess about a person, not a
measurement. Use it for what went wrong and why. Use the scripted players for how often.

## The brief

> You are a playtester. Play ONE whole match of the strategy game this tool opens, alone, from the first turn to the end,
> as this person: **CHARACTER**
>
> You have one tool, a command line program:
>
> - `node scripts/playtest/seat.mjs new GAME --seed SEED --seat SEAT --style STYLE` once, to begin. It prints the rules,
>   the commands and the first screen.
> - `node scripts/playtest/seat.mjs do GAME "<commands>"` as often as you like. One line can hold several commands,
>   separated by ";". It prints what came of them.
> - `node scripts/playtest/seat.mjs finish GAME '<answers as JSON>'` once the match is over.
>
> Fair play. All you know of the game is what this tool prints. Do not read, list or search files, do not write scripts,
> do not start a second game, do not try anything out elsewhere first. One call at a time. Nothing can be taken back: play
> on after a mistake, a mistake is a finding.
>
> Play until it says THE MATCH IS OVER (75 turns at most). When there is nothing this person would do, let time pass
> (`end 3`), and say so in a note.
>
> Write a note at the moment you feel it, as this person: `note stuck …` (you do not know what to do, or an order was
> refused and you do not see why), `note confused …` (a word or a number you cannot make sense of), `note bored …`
> (nothing to decide, nothing happens), `note cheated …` (something was taken from you and it seems unfair or nobody told
> you), `note fun …`, `note idea …`. Name the thing and why, in one or two sentences. No note for the sake of a note.
>
> At the end answer honestly, as this person, naming turns and things:
> `{"fun": 1 to 5, "again": "yes or no, and why", "stuck": "…", "bored": "…", "cheated": "…", "best": "…", "worst": "…", "change": "the one thing you would change"}`

## The characters

| style | who |
| --- | --- |
| `first-timer` | You have never played a game like this. A link brought you here and nobody explained anything. You read what is on the screen once, you do not look rules up again, and you do not calculate. Mostly you do what the game suggests or what sounds exciting, and you lose interest when nothing happens. You want to understand what is going on, and to feel that what you do matters. |
| `warrior` | You play strategy games to fight. You want armies on the march early, castles taken and held, enemies beaten. Talk bores you: a truce is only good for the next attack. You plan an attack properly (who stands there, how long the march is, what beats what). You want to win by the castles, and a good war is worth more to you than a safe win. |
| `builder` | You like to see a place grow. You build first, you keep every store working, you count costs before you spend. You want to win by the Great Work, or by science if that looks better. You stay out of wars, guard only what you must, take the alliances that keep you safe, and keep your word. |
| `diplomat` | You want to win through people: aid, favour, votes, alliances, the world council. You read what each ruler says and does, you answer every offer, and you keep every promise you make. An army is for safety only. |
| `explorer` | You are curious. You want to see everything the world holds: the far marker, the camps, every card and every command at least once. You aim for the expedition, but you would rather try something new than repeat what is safe. When a thing exists and does nothing, you notice. |
| `liar` | You play to win by deceit. You promise alliances to several rulers, you talk sweetly, you take what they give, and you betray when it pays most. You want to know whether lying really pays, whether the ones you cheat do anything about it, and whether anybody sees it coming. For the win itself you take whichever path is closest. |

## Seats and seeds

A nation's seat changes a match a great deal, so every character plays all six seats. The first-timer plays seed 1, the
world every first visitor of the page gets. The others share the seeds 2 to 7, each character on another seat of each:
seed = 2 + (seat + place in the list: warrior 0, builder 1, diplomat 2, explorer 3, liar 4) mod 6.
