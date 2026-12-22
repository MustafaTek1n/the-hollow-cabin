/** Tunables shared by server simulation and client prediction. Units: metres, seconds. */
export const TICK_RATE = 30;
export const DT = 1 / TICK_RATE;
export const SNAP_RATE = 15;

export const WALL = 0.15; // half thickness of a shared wall; each room owns its own half
export const DOOR_W = 1.0;
export const DOOR_H = 2.1;
export const CEIL_H = 2.75;
export const LEVEL_H = 3.25;

export const PLAYER_R = 0.27;
export const ENEMY_R = 0.28;
export const EYE_STAND = 1.62;
export const EYE_CROUCH = 0.95;
export const EYE_DOWN = 0.38;

export const WALK = 2.5;
export const SPRINT = 4.3;
export const CROUCH = 1.25;
export const CRAWL = 0.5;

export const REACH = 2.0;
export const MAX_PLAYERS = 4;
export const HAND_LIMIT = 5;
export const TRUTHS_NEEDED = 5;
/** How many tasks each hand deals. Each hand won breaks one seal on the door, and there are three seals. */
export const HANDS = [2, 2, 3];
export const TASKS = HANDS.reduce((a, b) => a + b);
/** With company: how long a turn at the table waits for the one it belongs to. */
export const TURN_TIME = 45;
export const GAMBLE_TARGET = 13;
export const FINALE_TIME = 95;
export const LAST_CALL_TIME = 70;
export const BLEED_TIME = 60;
export const RECONNECT_GRACE = 90;

export const PLAYER_COLORS = [0xa8432f, 0x4d7186, 0xb58b3a, 0x6f8055];
export const PLAYER_COLOR_NAMES = ['Pas', 'Arduvaz', 'Aşı boyası', 'Yosun'];
