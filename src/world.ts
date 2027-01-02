import { canopyLight } from './dimensional/air';
import { lighting, fallback, debugLight } from './dimensional/mode';
import { litSprite } from './dimensional/sprite';
import { handOut, lampSpot, monsterRig, stageLamp, type Actor, type Rig } from './dimensional/rig';
import { castScene, setFightView, shadowSwing } from './party';
import { followAt, followSnap, followStep, type Follow } from './bigworld/camfollow';
import { weakFoesHint, WEAK_FOES_HINT, xpFloatText } from './xphint';
import { HOLD_ARRIVE, holdView, newHold, STEER_MIN_TURN, tickHold, type HoldView, type SteerHold } from './bigworld/steerhold';
import { easeSpeed, hintDue, landGapOf, levelGapOf, NUISANCE_S, passThrough, strideRate, travelSpeedAt, zoneHintFor } from './bigworld/level-gap';
import { earnGems, hasteMult } from './gems';
import { gemTravelBlocker, planGemTravel } from './gemtravel';
import { armoryAt, armoryOf, armoryStock, autoBuy, keeperLine } from './bigworld/armories';
import { tele } from './analytics/hooks';   // [analytics] one-line hooks (docs/analytics-plan.md)
import { ledger } from './analytics/ledger';
import { itemCard, type ItemCard } from './ui/lootCard';
import { CampScene, CAMP_CLOSER, SEATS, TENTS, tentCount } from './camp-scene';
import { campLayers } from './camp-draw';
import { avatar, box, camp, chest, heroDress, ink, item, monster, rock, spellFx, tree, walker, heroKit, ACT, ARCHETYPES, foeName, wildName, type MonsterLook } from './art';
import { FacingTracker, cardinalFrom, cardinalToward, type Facing } from './walk-facing';
import { drawTownsperson, FOLK_LOOK, npcLook } from './townsfolk';
import { BIOMES, familyOf } from './palettes';
import { ADJECTIVES, REGIONS, isMagic, type Element } from './content';
import { generate } from './sprite-forge.js';
import { TreasureReveal, rarityOf, type TreasureReward } from './treasure';
import { altitudeAt, forgeParts, paletteBlend, CHUNK, BIOME, broadAltitudeAt, climateAxis, seaStructure, structureStep, BLOCKED, castleOf, wonderOf, danger, dread, elevation, mountainTrailAt, nearestLand, partyTile, planet, regionAt, regionBlend, SLOPE_MAX, Tile, TILE_KINDS, TILE_SPEED, PALETTE_SPEED, displayLevel, ALT_MAX, WATER, type Planet, type Poi, type PoiKind } from './bigworld/gen';
import { FORGE_REV, VAULT } from './bigworld/starforge-interior';
import { generateFloor, hashId, LAYOUT_REV, passable, pathTo, planInterior, T, THEMES, type Cell, type Floor, type InteriorPlan, type NpcRole, type Stop } from './bigworld/interior';
import { InteriorTrail } from './bigworld/interior-trail';
import { drawLamp, drawLive, renderFloor, renderRoofs, renderTowers, TILE, type GateTower, type Roof } from './bigworld/interior-draw';
import { blendOf, skinTheme, townSkin, type TownSkin } from './bigworld/town-skin';
import { drawTownLampPosts, drawTownNight, townLightLevel, townLights, type TownLight } from './bigworld/town-night';
import { compass, farWords, KIND_WORD, placeLine, rumourLine, villagerLine, wrap, type TalkContext } from './bigworld/town-talk';
import { daysFor, etaSeconds, formatEta } from './bigworld/travel';
import { track } from './bigworld/track';
import { BUILD_MS, Chart, PLAN_WIN, WIN } from './bigworld/stream';
import { pickFauna, type FaunaPick } from './bigworld/fauna';
import { placeForRegion } from './bigworld/place';
import { bookLine, BOOKS_PER_VISIT, READ_SECS, shelvesBy } from './bigworld/books';
import { isUnknownName, nameKnown, shownName } from './bigworld/known-names';
import { boatBack, boatFront, drawLandmark, peak, poiSprite, reeds, seaMonster } from './bigworld/sprites';
import { Heightfield, bearingOf, LANDMARK_VIEW, visibleLandmarks, type SkyLandmark } from './bigworld/skyline';
import { Ground3D, HI_Q, HW, HH, type FarStruct } from './bigworld/ground3d';
import { FRAME_LO, newQuality, tuneQuality } from './bigworld/quality';
import { seaKey, SEA_KINDS } from './bigworld/sea3d';
import { CODE_SOLID, hasStructure, peekStructure, type Structure, type StructPlace } from './bigworld/structures';
import { dayLight, dayLightNow, dayOfYear, moonlight, sceneTint, skyGradient, smooth, tintMul, TOWN_WINDOWS, type DayLight } from './bigworld/sky';
import { readForced, WeatherState, type Forced } from './bigworld/weather';
import { moonPhase } from './bigworld/moon';
import { SunDisc } from './bigworld/sun';
import { NightSky } from './bigworld/nightsky';
import { globeView } from './bigworld/starglobe';
import { drawForgeAsh, drawForgeLight, drawForgeSmoke } from './bigworld/forge-fire';
import { ashShare } from './bigworld/forge-ground';
import { drawFlash, drawNightLamps, drawRainbow, drawSun, Precip } from './bigworld/precip';
import { bowSunFactor, bowView, compassBearing, sunPosition, type SunPos } from './bigworld/rainbow';
import { bearingStep } from './bigworld/celestial';
import { laneAlpha, laneBox, laneStep, type Box } from './bigworld/lane';
import { Prop } from './bigworld/flora';
import { bigTree, speciesFor } from './bigworld/trees';
import { speciesOfCode } from './bigworld/tree-species';
import { backdropRing, isWooded, woodsAt } from './bigworld/backdrop';
import { camAim, camStep, spriteFacing, walkGate } from './bigworld/facing';
import { looseCam, looseReset, looseStep } from './bigworld/loosecam';
import { clearance, LookAround, lookCam, lookSky, raised, wrapRad } from './bigworld/lookaround';
import { ZOOM_OCTAVE, zoomFrom, zoomPlace } from './bigworld/zoomscale';
import { CLIMB, G1 } from './bigworld/slopes';
import { mountainLanding, rescueParty, unstuckSpot } from './bigworld/migrate';
import { camAt, climbFile, colAt, CX, depthOfRow, formation, pxAt, rowAt, PARTY_Y, STAGE_CLOSER, STAGE_IN, STAGE_OUT, ZOOM_CHASE, type Cam, type Spot } from './bigworld/view3d';
import { bearingBetween } from './bigworld/north';
import { angle, bearingTo, cross, dot, faceCoords, faceOf, fromFace, norm, RADIUS, rightOf, scale, tangent, tileOf, turn, walk, type V3 } from './bigworld/sphere';
import { decideLog, type DecideLog } from './bigworld/decide-log';
import { ageOpenChests, openChestAlpha, openChestNear, openChestsShown, recordOpenChest } from './bigworld/openChests';
import { markSiteOpened, SITE_BREATHER, SITE_GEAR, SITE_SPOT, siteCue, siteEmpty, siteOfPoi, stashesNear, type ChestSite } from './bigworld/chestSites';
import { stashProp } from './bigworld/stash-art';
import { advanceExplore, coverage, EXPLORE_GO, exploreDone, newExplore, type ExploreEnv } from './bigworld/exploremode';
import { dropDest, nextDest, queued, sideTrip, type Dest } from './bigworld/side-trip';
import { flood, lineClear, planRoute, slopeCost, type Flood } from './bigworld/path';
import { allowed, AIR_SPEED, classifyWater, crossesOcean, flyToward, has, SHIP_SPEED, vesselFor, walkTiles, WALK_COST, WaterKind, waterKindAt, waterSpeed, type Mode, type VehicleId, type Vessel, type WaterMap } from './bigworld/water';
import { makerLines, migrateVehicles, unlock, vehicleQuest, MAKERS } from './bigworld/vehicle-quests';
import { AT_SHIP, bestLanding, clearField, flightPath, landingBy, landingVeto, parkNear, pathTiles, planTrip, stopLanding, stormAt, type Trip } from './bigworld/airship';
import { heardOfPorts, anchorage, atSea, AT_DOCK, berth, dockedAt, landOf, seaGridReady, freeSail, harbourAt, harbourOf, nextSeaTry, planSea, routeTiles, seaOpts, seaRoute, settleShip, voyageOf, type Harbour, type SeaPlan, type SeaTries } from './bigworld/ports';
import { isForgePart } from './bigworld/starforge3d';
import { crossesMoat, inMoat, isleCentre, isleDistance, MOAT_NAME, MOAT_OUT, onForgeIsle } from './bigworld/ember-isle';
import { crewRoles, crewSpots, drawDeck, drawFightDeck, fightSpot, berthAt, onShip, type DeckScene } from './bigworld/deck';
import { airshipShadow, canoeBack, canoeFront, makerPortrait, shipBack, shipFront, wadeRing, waterLine } from './bigworld/vehicle-art';
import { LongRoute, type RouteWater } from './bigworld/route';
import { contactLine, HEALER_LINES, MERCHANT_LINES, questCast, QUEST_VISIT_MAX, type QuestCall } from './bigworld/quest-visit';
import { castleLine, castleTour, cryptFight, CRYPT_GOLD, CRYPT_XP_MIN, openSecret, rulerLine, sayLines, secretBits, towerLine } from './bigworld/castle-gen';
import { addFx, banquetLine, courtFolk, courtLine, featureSeen, keepCtx, gateFarewell, gateGreeting, keepVisit, markFeature, markRoom, markStep, mysterySecrets, roomSeen, solved, solvedCount, stepFx, stopEvent, type CourtFolk, type Gain, type KeepEvent, type KeepVisit } from './bigworld/castle-life';
import { drawCourtFolk, drawKeepFx } from './bigworld/castle-life-draw';
import {
  addRep, castleDecor, castleTitle, chatterLine, cleanRec, crierNews, playActivity, RARE_MERCHANT_NAMES, rareMerchantToday, rareStall, REP_GAIN, REP_NAMES, repDiscount,
  repTier, NIGHT_REST_MINUTES, REST_BONUS, REST_MINUTES, restMult, spawnFolk, stepFolk, takeDaily, townActivities, townSecrets, visitRep,
  dailyLeft, strangerFolk,
  type Activity, type ActivityResult, type ChatCtx, type Decor, type Folk as TownFolk,
} from './bigworld/town-life';
import { drawActivity, drawEmote, drawFolk, drawFx, drawGlint, drawRareStall, drawSmoke, drawSpark, drawTorchGlow, sparLunge } from './bigworld/town-life-draw';
import { markSeen, settleVenue, STRANGER_STOP, strangerSpot, visitStop, whereIn, type Perk, type VenueOut } from './bigworld/town-venues';
import { NIGHT_SECS, townTour, type TourExtra } from './bigworld/town-tour';
import { ambushed, chase, foeTraits, nextNeed, partyPace, pickBattle, provoked, questWants, onHunt, type FoeTraits, type Pick } from './bigworld/engage';
import { chestTaken, Explorer, interiorProgress, type InteriorProgress, markSpot, resetLayout, SHARD_CAP, spotFound, takeChest, type WorldSave } from './bigworld/explore';
import { EventBus, type WorldEvents } from './bigworld/events';
import { RoadFolk, stopForTalk, type Folk } from './bigworld/roadfolk';
import { Wildlife, type Animal, type View as WildView } from './bigworld/wildlife';
import { drawFireflies, wildShadow, wildSprite, WILD_OX, WILD_OY, type Pose as WildPose } from './bigworld/wildlife-draw';
import { Ambient as Lively, type View as LivelyView } from './bigworld/ambient/layer';   // [lively] flowers, farms, folk at work
import { actPose, drawHeld } from './bigworld/ambient/art';
import { logTalk } from './bigworld/talk-log';
import { castingLight, drawLightMap, drawShadows, LAMP_H, partyLightLevel, type Caster, type Light as ShadowLight } from './bigworld/shadows';
import { findLights, lightKindOf, litPoints, quietly, setPartyLights } from './lights';
import { FOE_CLOSE, markTalked, npcDetour, NPC_CONE, NPC_BESIDE, NPC_GIVE_UP, NPC_NEAR, talkedTo, TalkScene, TALK_OUT, TALK_REACH } from './bigworld/npc-talk';
import { bounce, drawRing, drawRipples, drawTag, AIR_TAP_CSS, engageOnTap, giftLine, GOLDEN_JELLY, hitTest, npcGift, npcLine, npcOf, pullsParty, rareBounty, rareFlees, RING, type TapBox } from './bigworld/fieldtap';
import type { ChartPoi } from './bigworld/stream';
import {
  attack, BOSS_TIME, combatLevel, homeHp, homeShare, normalPain, dungeonLevel, livePain, landGoldShare, earnGold, earnXp, encounterLevel, interval, loot,
  XP_MINUTES, xpGap, xpMinutes, xpMinutesHere, earnXpFrac, bossGold, capOneOff, chestGold, tierCost, partyLevel, CHEST_GOLD_BONUS, GEM_CHEST_CHANCE, format, gearCap, heroHp, tierPrice, lootTier, monsterGold, monsterHp, monsterXp, partyHp, partyPower, perk, rates, recordKill, spells, tierCap,
  REGEN, REST_AT, REST_RATE, REST_UNTIL, RESPAWN_HP, TOWN_RATE, slots, type Game, armoryState, MAX_TIER,
  partyDps, gearLevel, gearType, heroNames, powerRatio, WALL_RATIO,
  BOSS_AOE, BOSS_BIG, BOSS_ENRAGE, ONE_SHOT_CAP, ONE_SHOT_RATIO,
} from './economy';
/**
 * t378u: Haste doubles live gold (chests, bosses) as well as XP, as its card says. 2026-12-14: gold from lands
 * the party has outgrown fades as their XP does (economy.landGoldShare), at least 1 coin.
 */
const liveGold = (g: Game, gold: number) => Math.max(1, Math.round(gold * hasteMult(g, Date.now()) * landGoldShare(g)));
// [groups] enemy groups and FF-style rounds (from fix-gold-hud; combat.ts / foe-group.ts are pure)
import { ADD_HIT, BOSS_ROUNDS, bossMove, type BossMove, attackName, fightXpExact, foeStyle, groupHitScale, groupHp, roundSim, turnOrder } from './combat';
import { bulkOf, captainAdds, dungeonGroupSize, groupSize, layoutGroup, countByKind, guardianAdds, HERO_LINE, MAX_GROUP } from './foe-group';
import { groundAt, logical, stageFeet, stagePx, setBase, BASE, STAGE_BOTTOM, STAGE_TOP, type MiniStage } from './projection';
import { backed, fightCircle, stageFrom, stageTo, type FightView } from './bigworld/fight-view';
import { bestYaw, fightCam, onStage, placeFoes, type FoeSlot, type Probe } from './bigworld/fight-ground';
import { arenaLook, arenaMask, arenaStep, cleared, type ArenaMask } from './bigworld/arena';
import { lull, LULL_ARRIVE, packPain, WILD_GREAT, WILD_LOOT, wildMore, wildPain, WILD_XP } from './bigworld/fight-pace';
import { addTrail, approachTiles, dangerLimit, FARM_RADIUS, farming, recordWipe, respawnPoint } from './bigworld/offline';
import { CAMP_DETOUR, CAMP_HEAR, campAt, campById, campsBeside, campsNear, campUnlocked, ensureCamps, fallbackCamp, HEARTH_ID, isCampId, unlockCamp, type Camp } from './bigworld/camps';
import type { Sfx, Track } from './audio';
// [jobs] turn-based presentation (from fix-gold-hud) driven by the job battle layer
import {
  boatPose, drawHero, drawHeroFacing, drawHeroShadow, drawLanternDown, lanternState, probeHero, lanternDownTime, lanternUpTime, partyHome, drawShots, foeAct, foeBarY, foeDistance, foeHits, foePose, foeStanding, foeVisible, partyFrame, partyFwd, partySide, queueFoeTurn,
  queueTurn, roundPause, setHeroStates, setNumberFormat, shownFoeHp, stepTurns, turnsBusy, HERO_SCALE,
  spellOver, spellUnder, spellZoom, setIdle, setMiniStage, setVictory,
} from './party';
import { JobBattle } from './jobs/battle';
import { stealGold } from './jobs/steal';
import { clampHit, dealtCap, painScaleClamped, topUp } from './jobs/balance';
import { PIXEL_FONT } from './ui/font';
import { JOBS } from './jobs/data';
import { allHome, archeOf, callHome, gatherAt, homeSecs, planVisit, regroup, stepMates, type FindEvent, type Mate } from './bigworld/companions';
import { Drift, Squad } from './bigworld/squad';
import { CHEST_R, footprint, Sidestep, type Obstacle, type Pt } from './bigworld/sidestep';
import { LavaBank } from './bigworld/lava-bank';
import { HaulRig, type HaulPose } from './bigworld/haul';
import { HULL, Seaway, type Hazard } from './bigworld/seaway';
import { alongside, atEnds, floats, PILOT_EVERY, pilotSteps, refloat, refloatVoyage } from './bigworld/pilot';
import { ARRIVE, reached, seek, SPEED, STUCK, TURN_BOOST, TURN_RATE } from './bigworld/seek';
import { addMapped, AreaScan, farPlaces, nameList } from './bigworld/area-map';
import { aimText, caveById, caveOfChunk, claimedText, HALL_AGAIN, HALL_MAX, hallFor, hallKeeperLine, isCaveId, type Aim, type Hall } from './bigworld/landmark-interior';
import { castleWalls, PLACE_PX, placeObstacles, specOfPoi, type LandmarkSpec } from './bigworld/landmarks';
import { calmAt, CASTLE_NEAR_K, landmarkBoost, nextReach, PROP_END, propFade } from './bigworld/horizon';
import { foeBodies, touching } from './bigworld/contact';
import { deckCamera, layoutLabels, LEVEL, ScoutCam, scoutCamera, scoutReach, type LabelIn } from './bigworld/scoutcam';
import { groundDepth, paintSheets, type Sheet } from './bigworld/mapfade';
import { FIRST_FIGHT_DELAY, firstFightXp, gentleFight, guardianAllowed, lookoutEmote, lookoutHigh, lookoutYaw, LOOKOUT_SECONDS, startCalm, type Lookout } from './bigworld/lookout';
import { spotAt, spotId, spotName } from './bigworld/atlas';
import { Arrival, arrivalEmote, arrivalSeen, ARRIVAL_SCALE, CARD_TOP, CHEER_AT, CHEER_SECS, clearSweep, drawNameLabel, drawTitleCard, FIGHT_SECS, hides, markArrival, mixCam, ORBIT, partyInView, PITCHES, ringOf, shotCam, sizeOf, spotAngles, spotGap, spriteSize, type Shot, type ShotPose } from './bigworld/arrival';
import { pickRumour, placeById, placesOf, STARFORGE_BOSS, STARFORGE_ID, type Place } from './bigworld/places';
// [t416u] region-exclusive monsters, the bestiary and the secret isle
import { guardianLook, memberOf, spawnHome, wildSpecies } from './monsters/spawn';
import { seeMonster, winMonster } from './monsters/bestiary';
import { HOME, isNight, localsOf, NEAR_RADIUS, nearKinds, raresOf, speciesById, type SpawnCtx } from './monsters/species';
import { inIsle, isleDrift, isleHint, ISLE_ID, ISLE_LAIR_ID } from './monsters/isle';
import { sparkle } from './monsters/sparkle';
// KO and healing between fights (2026-12-11, Todd: FF rules): vitals.ts rules, the KO sled, springs.
import { badlyHurt, bagOf, campRest, church, dragSpeed, fieldCare, koCount, livingHp, livingOf, needsCare, needsRest, newCareClock, restock, restoreParty, SPRING_COOLDOWN, syncPool, vitalsOf, wipePenalty, WIPE_HP, type CareEvent } from './vitals';
import { drawRope, drawSled, fitSled, sledPlan, sledScreenBox, SLED_GAP, SLED_MARGIN, type Band } from './sled';
import { springDry, useSpring } from './bigworld/springs';
import { drawLevelUps, LEVEL_SECS, levelTop, mergeLevelUps, type LevelUp } from './levelFloat';

setNumberFormat(format);

const W = 180;
const H = 320;
/** Chase camera (design §3.3): sprite scale reference (px per tile at the party, close view) and prop size. */
const PX_REF = 18, PROP_K = 1.25;
/** The party's screen column; its feet stand on row PARTY_Y. */
const VIEW_X = 90;
const ZOOM_KEY = 'idle-fantasy.zoom';
/** The view the airship cruises at (a scout level 1..4), kept from flight to flight like the zoom. */
const AIR_VIEW_KEY = 'idle-fantasy.air-view';
/**
 * The airship's height is the zoom (Todd 2026-12-27: "when you zoom out, the airship goes up with you for a little bit
 * at least"): it climbs this share of the way with the camera, which leaves it behind for the rest, so it shrinks a little.
 */
const AIR_CLIMB = 0.6;
/**
 * It holds its height over hills and valleys while they take up no more than this share of the drop below it, and
 * meanwhile settles toward its usual height over the land this slowly (tiles of altitude a second).
 */
const AIR_ROOM = 0.75, AIR_DRIFT = 0.5;
/** On deck: screen px per tile the party's lamps reach by. */
const DECK_LAMP_PX = 22;
/**
 * On deck (Todd 2026-12-27: the closest zoom shows the characters on the ship "no matter where the airship is in
 * altitude"): the ship's waterline row and scale there. It is held on the screen and no longer floats over its shadow.
 */
const ON_DECK = { y: 224, scale: 1.7 };
/** [talk-zoom] A slide along an obstacle needs at least this much of the walk gate (facing.ts walkGate). */
const SLIDE_GATE = 0.05;
/** Places that get floating labels up high (t419u). */
const SCOUT_LABEL = new Set(['camp', 'town', 'port', 'castle', 'landmark', 'wonder', 'tower', 'volcano', 'shrine', 'ruins', 'dungeon', 'cave']);
/** Seconds a detour may go without getting 8 tiles closer before trying the other way (t388u). */
const DETOUR_PATIENCE = 240;
/** Milliseconds per frame for building the long route (route.ts): its tile-by-tile check samples ~10-20k tiles. */
const LONG_MS = 3;
/** Side trips (wander points) never lie more than this many tiles above the party. */
const WANDER_CLIMB = 5;
/**
 * [mountain-wide] Mountain paths (Todd 2026-12-12: they walk up, a chest appears, they turn round for
 * it): once on a switchback on a real mountainside (natural grade >= CLIMB_GRADE) the party keeps to
 * the path, with no chests, wandering, chats or camp detours, until it has been off the trail for
 * CLIMB_OFF s (the top or the bottom). Fights still happen (a foe close by on the way, one that gives
 * chase, any tapped target); the stuck detector (level >= 2) or CLIMB_MAX s lets go, then not again
 * for CLIMB_REST s.
 */
const CLIMB_GRADE = 0.9, CLIMB_OFF = 3, CLIMB_MAX = 300, CLIMB_REST = 30, CLIMB_FOE = 8;
/** [mountain-wide] Bearing (rad) to the next path node past which, on a mountain path, the party slows to turn round first (a hairpin). */
const HAIRPIN_A = 1.2;
/** [mountains-wide] Path nodes nearer the party than this (tiles) are not aimed at (but for the last). */
const AIM_MIN = 1.1;
/** [mountains-wide] The straight way on is looked at this far (tiles, inside the long route's reach) for ranges; up and down more than RELIEF_MIN tiles plans the long route, at most every RELIEF_EVERY s. */
const RELIEF_REACH = 220, RELIEF_MIN = 24, RELIEF_EVERY = 20;
/** A chart route toward a point off the chart that climbs this many tiles asks for the long route (route.ts). */
const CLIMB_LONG = 4;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
type Context = CanvasRenderingContext2D;

export function hash(seed: number, x: number, z: number) {
  let v = (seed ^ Math.imul(x, 0x45d9f3b) ^ Math.imul(z, 0x27d4eb2d)) >>> 0;
  v = Math.imul(v ^ v >>> 16, 0x7feb352d);
  v = Math.imul(v ^ v >>> 15, 0x846ca68b);
  return (v ^ v >>> 16) >>> 0;
}

// The ray-sphere intersection is invariant at this resolution: bake the inverse map once,
// then sample the endless seeded plane in unwrapped arc coordinates (curved little planet).
/** Fast travel: a short walk-out before the dissolve, and a grace period after arriving. */
const TRAVEL_OUT = 0.5, TRAVEL_IN = 0.8;
/** Defeat sequence (design §4.5): heroes fall and fade, the screen dims, they reappear at camp. */
const FALL = 1.4, DIM = 0.6, RISE = 0.8;
const VICTORY_BEAT = 1.5;
/** GB-137: where the campfire stands on the stage (canvas px), a little ahead of the party's feet. */
const ease01 = (t: number) => t * t * (3 - 2 * t);
const CAMP_AT = stageFeet(0, 0.9);
/** Campfire scene points (fire sprite units at the stage hero scale) in canvas px / stage ground units. */
const campPx = (x: number, y: number) => ({ x: CAMP_AT.x + x * HERO_SCALE, y: CAMP_AT.y + y * HERO_SCALE });
const campGround = (x: number, y: number) => { const q = campPx(x, y); return groundAt(q.x, q.y); };
const campTents = () => TENTS.slice(0, tentCount(4));
/** Interiors (design §2.10): walk speed in tiles/s, entry/stairs pauses, boss-door patience, counter wait. */
const IN_SPEED = 4, IN_FADE = 0.6, STAIRS = 0.5, BOSS_WAIT = 60;
/** [ports] The sea in the way of the walk this long (s) with no SEA_GAIN tiles nearer its goal: sail instead (seaInWay). */
const SEA_PATIENCE = 30, SEA_GAIN = 20;
/** [ports] On foot to a place across the water (acrossOnFoot): this long (s of free walking) no ACROSS_GAIN tiles nearer: the next sea try. */
const ACROSS_PATIENCE = 120, ACROSS_GAIN = 30;
/** [ports] Near the ship's harbour but no nearer for this long (s): its boat rows in and the party boards. */
const DOCK_STALL = 20;
/**
 * Todd 2026-12-13 (idle-friendly bosses): at "Tap to face <boss>" the fight starts on its own after
 * this many seconds without a tap. After a lost boss fight (out of rounds) it waits for a tap again
 * (BOSS_WAIT, then the party climbs out to train), so a party too weak never loops on the boss.
 */
export const BOSS_AUTO = 5;
/** A visit away (app in the background, closed) inside a dungeon is caught up live, at most this long (game s) and in steps of CATCHUP_DT. */
export const CATCHUP_MAX = 900;
const CATCHUP_DT = 0.1;
/**
 * Arriving (Todd 2026-12-13, The Whispering Crypt): within NEAR_GOAL tiles of the destination, a party
 * that has not got NEAR_GAIN tiles closer for NEAR_STALL seconds (a ledge, a wall of rock, the last
 * tiles of a range in the way) has arrived: it walks in, or the walk ends there. Never a loop.
 */
export const NEAR_GOAL = 16, NEAR_STALL = 8;
/** Further out, in the last stretch (LAST_STRETCH tiles), the same after FAR_STALL seconds without a tile gained. */
export const LAST_STRETCH = 40, FAR_STALL = 30;
const NEAR_GAIN = 1;
/** Seconds after leaving a dungeon unbeaten before the party goes back in (the overworld's own 10 min). */
export const REENTER = 600;
/** Quest interiors: the party walks in once this close (tiles) to a place a live quest step points at. */
const QUEST_DOOR = 4;
/** Places the party walks into (discover): castles, dungeons, caves, towers, volcanoes, ruins, wrecks and wonders. */
const ENTERABLE: ReadonlySet<string> = new Set(['wreck', 'dungeon', 'castle', 'wonder', 'cave', 'tower', 'volcano', 'ruins']);
/** A place is reached (discovered, entered) within this many tiles of it: a "Walk there" counts as arrived
 *  under 5 tiles and momentum can carry the party off again ~2 tiles out (ports on the shore, dungeons in the hills). */
/** What a tap sends the ship to. */
const SEA_MARKS: ReadonlySet<string> = new Set([...SEA_KINDS, 'shard']);
/** How far off (tiles) a sea landmark is seen; half the width of a wreck or sea marvel as drawn; places the ship need not go round (walls and land); those found from alongside. */
const SEA_VIEW = 170, SEA_PLACE_R = 1.6, SEA_PASS = new Set(['town', 'port', 'castle']), SEA_FINDS = new Set(['wreck', 'marvel', 'island', 'shard']);
/** A Star Shard is picked up from a few steps off (Todd 2026-12-27: walked through, nothing happened). */
const SHARD_REACH = 4;
/** Places whose own inside claims them (claimInside), as a landmark's does: not towns and ports, claimed on arrival. */
const CLAIM_INSIDE = new Set<string>(['castle', 'dungeon', 'ruins', 'tower', 'cave', 'volcano', 'wonder', 'wreck']);
/** How long the party stands at a sight in the Starforge (s): time to read it. */
const SIGHT_SECS = 5.5;
/** Fewest steps between fights in its halls: they are long, and there is much to see. */
const FORGE_STEPS = 24;
/** The Starforge is huge: its Enter button shows this near it (tiles). */
const FORGE_DOOR = 40;
const PLACE_REACH = 1.6, DEST_REACH = 4.5, DEST_GRACE = 25;
/** Reach (tiles) for a place just arrived at (arrivedAt), within DEST_GRACE: its own ground. */
const ARRIVED_REACH = 7;
/** Inside landmarks: gold of a chest in there (s of the live chest rate); how far off a visit cut short is still taken up again (tiles). */
const HALL_GOLD_SECS = 60, HALL_NEAR = 20;
/** Seconds a logged speech bubble stays up past its usual time, before it flies into the HUD tools' ⋯ button (Todd 2026-12-15). */
export const TALK_LINGER = 2;
/** Interior speech bubbles keep below this (logical px): the HUD stats, place and quest lines sit above. */
const BUBBLE_TOP = 74;
/** t381u: seconds the party waits at an armory counter (longer while the shop sheet is open, up to this). */
const ARMORY_HOLD = 90;
/** Every change of view dissolves the last frame into the next (design §2.8 rule 7: no cuts, no black). */
const DISSOLVE = 0.7;
/**
 * The interior action bar (a pixel window above the nav tabs): place, progress, and a small Leave on the
 * right, clear of the tabs and the screen edge (Todd 2026-12-28: the big one was too easy to hit).
 */
const BAR = { x: 4, y: 257, w: 172, h: 27 }, LEAVE_BTN = { x: 137, y: 261, w: 35, h: 17 }, OFFER_BTN = { x: 16, y: 112, w: 148, h: 18 };
/** In a dungeon Leave takes two taps: the second within this many seconds, but not so fast that it is one jittery tap. */
const LEAVE_CONFIRM_S = 3, LEAVE_DOUBLE_S = 0.35;
/** Seconds the action bar's second line names where a town or castle is, right after walking in. */
const ARRIVAL_NOTE_S = 4;
/** Towns and castles are drawn closer (18 px per tile, heroes at full size, like the map's close camera). */
const IN_ZOOM = 1.5;
/** Where the camera keeps the leader (zoomed units), and the band between the HUD and the action bar. */
const IN_VIEW_TOP = 30, IN_VIEW_BOTTOM = BAR.y / IN_ZOOM;
/** GB-135: town NPCs turn to face the party when it comes within this many tiles. */
const NPC_TURN = 2.6;
/** Town visit pacing (design §2.11): seconds between visits (safe regions sooner), and the idle visit cap. */
const TOWN_GAP = 150, TOWN_GAP_SAFE = 90, TOWN_VISIT_MAX = 95;
/** A long stay in a town: how often the companions pick new things to do (seconds). */
const STAY_MIX = 75;
const DAY = () => Math.floor(Date.now() / 86_400_000);
/** Small keepsakes companions pick up in town (flavour only). */
const MATE_TRINKETS = ['a lucky pebble', 'a faded ribbon', 'a sprig of mint', 'a bent old coin', 'a bright feather', 'a carved wooden bird', 'a smooth sea-glass', 'a pressed flower'];
/** What an activity's item prize is called (town-life.ts). */
const ACTIVITY_PRIZE: Record<Activity['kind'], string> = { wish: 'A wishing-well gift', wrestle: 'An arm-wrestling prize', fortune: 'A lucky charm', fish: 'Something off the hook', dummy: 'A training reward',
  darts: 'A darts prize', dice: 'A lucky roll', song: 'A gift from the crowd', taste: 'A baker’s thanks', duel: 'A duelling prize', potion: 'A spare flask' };
/** Big castles: a castle chest's gold (fraction of a dungeon chest), and the blessing for exploring a keep end to end. */
const CASTLE_CHEST_GOLD = 0.6, KEEP_BLESSING_MIN = 20;
const RULER_LINES = [
  'Welcome, travellers. The roads grow dark beyond our borders.',
  'Our scouts speak of shards falling from the sky. Keep your eyes open.',
  'Rest here as long as you need. The armory is at your service.',
  'Old ruins wake in the wild lands. Bring back their treasure, and their tale.',
  'You walk far for so small a band. The kingdom thanks you.',
  'Beyond the sea lie lands no map has finished.',
];
/** Seconds without input before autopilot detours and danger avoidance resume. */
const IDLE_AUTOPILOT = 6;
/** Stuck detector (checkStuck): free to walk this long (s) and yet within STUCK_NET tiles of where it was. */
export const STUCK_WINDOW = 10, STUCK_NET = 2.5;
/** ... and over a longer stretch (s): back and forth between two goals gets nowhere either. */
export const STUCK_LONG = 45, STUCK_LONG_NET = 8;
/**
 * Net progress must also be at least this share of the ground actually covered in a window (Todd
 * 2026-12-12: "walking around in the same place forever"). A fast walker (x2.25 over the lands it has
 * outgrown) can cover 35 tiles in STUCK_WINDOW and still end a few tiles from where it began, which a
 * fixed tile count mistook for progress; going round in circles never reaches this share.
 */
export const STUCK_EFFICIENCY = 0.15;
/** Resting in an explored area: within this many tiles of its heart the party roams freely. */
export const REST_ROAM = 12;
/** From this escalation level on (after replan, other side, the group in the way, side goals dropped), shove. */
export const SHOVE_LEVEL = 5;
/** A shove: walk to a point this many tiles out on a fixed heading, for at most this long (s). */
export const SHOVE_TILES = 10, SHOVE_SECS = 6;
/** Dead ends (noteDeadEnd): a route back to where the last began counts within this long (s) of it; kept off this long (s). */
export const DEAD_END_LAP = 300, DEAD_END_SECS = 20 * 60;
/**
 * Stuck-party safety net (checkUnstuck, Todd 2026-12-15): the player cannot steer the party out of a
 * dead end, so a party that stays within UNSTUCK_RADIUS tiles of one spot for UNSTUCK_SECS seconds of
 * free walking is warped UNSTUCK_HOP_MIN..UNSTUCK_HOP_MAX tiles aside to open ground and walks on.
 * - Only free walking time counts (the stuck detector's own test, walkFree): fights, towns and
 *   interiors, shops, chests, chats, cutscenes, rests, vehicles, travel, a held stop at the destination,
 *   the player steering, and a paused or backgrounded game (no update, no clock) add nothing.
 * - 180 s: the stuck detector (checkStuck) escalates every STUCK_WINDOW (10 s) and has tried replans,
 *   the other side, fighting through and dropping every side goal many times over by then; the longest
 *   deliberate outdoor waits (a boss door, a shop counter) are 60-90 s and are not free walking anyway.
 * - 12 tiles: even the slowest ground (TILE_SPEED 0.45 x SPEED 2.25, ~1 tile/s) covers ~180 tiles in
 *   that time, and a switchback climb or a step round a group drifts well past 12 tiles long before;
 *   circling on a path or pushing at a range a few tiles across stays inside it.
 * - The hop clears the stuck circle (12 + 4) and looks up to 60 tiles out for open ground.
 */
export const UNSTUCK_SECS = 180, UNSTUCK_RADIUS = 12, UNSTUCK_HOP_MIN = 16, UNSTUCK_HOP_MAX = 60;
/**
 * Lap watchdog (checkLaps, Todd 2026-12-22: "Going around and around not getting anywhere. Make sure they can
 * always navigate everywhere they need to go"). checkUnstuck sees circles a few tiles across; this one sees laps
 * of any size: tiles of free walking over ground already walked (within LAP_NEAR tiles of a spot passed LAP_GAP
 * or more tiles of walking ago) since the party last got LAP_GAIN tiles nearer its destination than ever before.
 * LAP_TILES of that is going round and round; while a route checked all the way to the destination is getting
 * shorter (it may well lead back out of a dead end) it takes LAP_CAP.
 */
export const LAP_NEAR = 8, LAP_GAP = 80, LAP_GAIN = 8, LAP_TILES = 200, LAP_CAP = 700;
/** Helped over (helpOver) at most this often on the way to one destination; how far along its route a party going round is set down. */
export const OVER_MAX = 6, OVER_HOP = 40;
/** Never set down further off than this (tiles); a plan whose party has got this far from where it was asked for is dropped. */
export const HOP_MAX = 120, OVER_STRAY = 40;
const FIGHT_LIMIT = 30;
/** Draw a foe: hand-made sea monsters, otherwise the monster forge. */
function foe(ctx: CanvasRenderingContext2D, look: MonsterLook, clock: number, flash: boolean, act = 0, view = 0) {
  if (look.special) seaMonster(ctx, look.special, look.size, clock, flash, view);
  else monster(ctx, look, clock, flash, act, view);
  if (look.shiny) sparkle(ctx, look.size, clock, look.seed);   // [t416u] a rare's tell
}

// [t416u] The sea roster now lives in monsters/species.ts (HOME.Sea).

const mix = (a: number[], b: number[], k: number) => a.map((v, i) => Math.round(v * (1 - k) + b[i] * k));
const hexRgb = (h: string) => { const v = parseInt(h.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const mixHex = (a: string, b: string, k: number) => { const x = hexRgb(a), y = hexRgb(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join(',')})`; };
const NIGHT = (pal: number) => pal === 3 || pal === 8 || pal === 9;

/** Sky for a blend of two palettes (design §2.8): every colour lerps, sun and moon crossfade. */
const WEATHER: { color: string; fall: number; drift: number; size: number; twinkle?: boolean }[] = [
  { color: '#ffc8dc', fall: 9, drift: 6, size: 1 },          // Sunpetal: petals
  { color: '#9cc872', fall: 7, drift: 9, size: 1 },          // Briarwood: leaves
  { color: '#f4dca0', fall: 1, drift: 22, size: 1 },         // Amber Dunes: blown sand
  { color: '#d8ff8a', fall: -3, drift: 3, size: 1, twinkle: true }, // Moonfen: fireflies
  { color: '#ffffff', fall: 12, drift: 4, size: 1 },         // Rimecrest: snow
  { color: '#b8a8a0', fall: 5, drift: 5, size: 1 },          // Ember Ruins: ash
  { color: '#d8fff4', fall: -6, drift: 2, size: 1 },         // Glasscoral: bubbles/spray
  { color: '#ffe0c0', fall: 2, drift: 14, size: 1 },         // Skyspire: seeds on the wind
  { color: '#c0f0ff', fall: -2, drift: 2, size: 1, twinkle: true }, // Starfall: sparkles
  { color: '#c8a8ff', fall: -4, drift: 3, size: 1, twinkle: true }, // Veilward: motes
];
const WEATHER_COUNT = 22;
// The climate looks (palettes.ts, 2026-12-14: Emerald Jungle ...) borrow their old biome family's light and
// weather: a raw LIGHT[i] there was undefined and threw in every overworld draw (Todd: "frozen image, still hear them walking").
const lightOf = (pal: number) => LIGHT[pal] ?? LIGHT[familyOf(pal)];
const weatherOf = (pal: number) => WEATHER[pal] ?? WEATHER[familyOf(pal)];
/** Per-biome light (multiply tint) and edge fog (design §2.8 rev 4); blended by the ambient weights. */
const LIGHT: { tint: number[]; fog: number[]; fogA: number }[] = [
  { tint: [255, 252, 244], fog: [226, 240, 228], fogA: 0.10 }, // Sunpetal: clear morning
  { tint: [222, 238, 218], fog: [122, 164, 132], fogA: 0.24 }, // Briarwood: green shade
  { tint: [255, 238, 204], fog: [246, 222, 170], fogA: 0.20 }, // Amber Dunes: heat haze
  { tint: [196, 194, 228], fog: [120, 110, 140], fogA: 0.36 }, // Moonfen: dusk mist
  { tint: [228, 238, 255], fog: [236, 242, 252], fogA: 0.30 }, // Rimecrest: cold glare
  { tint: [255, 212, 192], fog: [128, 80, 70], fogA: 0.30 },   // Ember Ruins: ember glow
  { tint: [224, 246, 250], fog: [204, 240, 240], fogA: 0.16 }, // Glasscoral: sea light
  { tint: [252, 246, 236], fog: [232, 226, 214], fogA: 0.14 }, // Skyspire: high, thin air
  { tint: [204, 208, 242], fog: [64, 64, 116], fogA: 0.30 },   // Starfall: starlit
  { tint: [218, 198, 242], fog: [94, 72, 124], fogA: 0.34 },   // Veilward: violet gloom
];

export interface Ambience {
  region: number; neighbor: number;
  /** Held ambient biome and the strongest other one; `mix` 0..1 is the other's share (hands over at 0.6). */
  biome: number; neighborBiome: number;
  mix: number;
  /** 0..1 toward the neighbour region (0.5 on the border). */
  regionMix: number;
  /** Monster level of the ground here (1 at home .. 60 at the far side) and whether it is an island: the land's music. */
  level: number; island: boolean;
  danger: number; power: number; atSea: boolean; inTown: boolean; port: boolean; inDungeon: boolean; dread: boolean;
  inBattle: boolean; battleKind: 'none' | 'normal' | 'dungeon' | 'guardian'; boss: boolean;
  /** Up in the airship (airship.ts): the flight theme plays. */
  flying: boolean;
  /** 0..1 how dark it is (light.night): region music turns to its night version. */
  night: number;
  /** Inside a castle, and the interior's theme, floor (0-based), depth and whether the boss is near (design §2.10). */
  inCastle: boolean; interior: { theme: string; floor: number; depth: number; boss: boolean; /** Inside a shrine or a landmark: quiet, no monsters. */ site?: boolean } | null;
  /** Foe size (1 normal, 2 great, 3 guardian) when in battle. */
  foeSize: number;
}

export interface Notice { title: string; detail: string; gear?: number; tone?: 'loot' | 'level' | 'region' | 'boss'; /** Tap to dismiss. */ tap?: boolean; /** From the world, not a panel's button: waits behind an open panel (notices.ts). */ world?: boolean }
/** Why the autopilot walks toward a point (routing: what to do when there is no way there). */
type Purpose = 'dest' | 'wander' | 'goal' | 'free' | 'route';
export interface Signals {
  toast: (n: Notice) => void;
  sound: (s: Sfx) => void;
  music: (t: Track) => void;
  save: () => void;
  region: () => void;
  /** Place context changed (region, biome, sea, town, battle): for the music layer (design §2.8). */
  place?: (a: Ambience) => void;
  /** Canvas-px position of the HUD element a treasure prize flies to ('gear': the Heroes tab; or 'gold' counter). */
  anchor?: (kind: 'gear' | 'gold') => { x: number; y: number } | null;
  /** The prize landed there (e.g. pulse the tab). `held`: the hold() token whose gold now shows. */
  collected?: (kind: 'gear' | 'gold', held?: number) => void;
  /**
   * Todd 2026-12-12: chest gold is granted at once but the HUD shows it only when its coins land.
   * hold() keeps `amount` out of the shown total and returns a token (heldCounter.ts); collected()
   * lets it in with the pulse; touchHold() restarts its timeout when its reveal begins; unhold()
   * lets it in at once (the reveal was cancelled).
   */
  hold?: (kind: 'gold', amount: number) => number;
  touchHold?: (held: number) => void;
  unhold?: (held: number) => void;
  /** t393u: a found item's reveal card (shown as the prize rises out of the chest). */
  itemCard?: (card: ItemCard) => void;
  /** t419u: the scout camera rose past bird's-eye: open the world map aligned with the view (main.ts). */
  scoutMap?: () => void;
  /** 2026-12-22: the map's terrain round the party, to lay over the ground on the way up to the map (mapfade.ts). */
  mapSheets?: () => readonly Sheet[];
  /** A logged speech bubble ran out (or was tapped away): it flies into the HUD tools' ⋯ button from here (logical canvas px). */
  talked?: (rect: { x: number; y: number; w: number; h: number }) => void;
  /** t381u: the party walked up to armory N's counter: open the shop (main.ts). */
  armoryShop?: (shop: { tier: number; town: string; keeper: string; line: string; first: boolean; /** Town reputation discount (0..0.12). */ discount?: number }) => void;
  /** A tap in the view, on foot, set a new destination: head to quest steps aside, as with the Map's Walk there (main.ts). */
  walkSet?: (sideTrip: boolean) => void;
}

/** [groups] One monster of an encounter: its look and name, and its battle spot (party-relative stage units). */
interface MemberSpec { look: MonsterLook; name: string; side: number; fwd: number }
/**
 * An encounter: `look` / `name` are the leader's look and the group's label. `group` (2-6 members,
 * foe-group.ts) is absent for a lone monster, which keeps the classic spot in front of the party.
 */
interface Target { p: V3; look: MonsterLook; name: string; boss: boolean; level?: number; guardian?: string; interior?: 'fight' | 'mini' | 'boss'; /** A rare elder of the high peaks: guaranteed better drop. */ rare?: boolean; group?: MemberSpec[];
  /** [t399u] Wild groups: temperament and pace, the party's call, and a chase under way (with its outcome). */
  traits?: FoeTraits; pick?: Pick; chase?: { outcome: 'caught' | 'escaped'; t: number; ambush: boolean }; passed?: boolean;
  /** [level-gap] Far below the party: touching it, the party walks on past it ("too easy", no fight, no kill); a nuisance is swatted (level-gap.ts NUISANCE_S). */
  swat?: boolean;
  /** [too-easy] Walked past as too easy: seconds it has stayed on the party since (a nuisance past NUISANCE_S). */
  easy?: number;
  /** Left behind (bubble shown): it stays on the map until well off screen, and no longer matters. */
  left?: boolean;
  /** Which side of the way the party passes it on (+1 right, -1 left), chosen once (berth()). */
  berthSide?: 1 | -1;
  /** The point the party steps round it by, fixed when the step-round starts, and when to give up on it (clock s). */
  berth?: { p: V3; until: number };
  /** Stepped round (or no room to, or the goal stands beside it): walk on, no more berths for this group. */
  berthDone?: boolean;
  /** The stuck detector widened the berth (tiles added to the room). */
  berthWide?: number;
  /** [fieldtap] The player tapped it: the party charges it from any distance. When it appeared (clock s). */
  tapped?: boolean; born?: number }
/** [groups] A group member in battle (party.ts reads it as a FoeView). */
interface Member extends MemberSpec { hp: number; max: number }
type Goal = { kind: 'chest' | 'mini' | 'down' | 'boss' | 'portal' | 'stop' | 'exit' | 'spot' | 'shelf' | 'sight'; at: Cell; index?: number };
interface Offer { slot: number; tier: number; price: number; label: string; bit: number; /** The rare travelling merchant's ware (town-life.ts). */ rare?: true }
interface PoiRef { id: string; kind: PoiKind; name: string; region: number; p: V3 }
interface Inside {
  plan: InteriorPlan; floor: number; map: Floor; art: HTMLCanvasElement;
  /** Towns: the colours they have outside, and the light of the country they stand in. */
  skin?: TownSkin; glow?: number[]; towers?: GateTower[];
  /** Lead hero position in tiles, the cell it last entered, the route ahead and the path behind it (for followers). */
  x: number; y: number; cell: Cell; route: Cell[]; trail: InteriorTrail | null;
  goal: Goal | null; stepIn: number;
  /** Library shelves still to read at (books.ts); reading right now (the leader faces the shelf). */
  reads?: Cell[]; reading?: boolean;
  fade: { kind: 'in' | 'stairs' | 'out'; t: number; done?: boolean; why?: Notice } | null;
  atBoss: boolean; bossWait: number; bossSeen: boolean;
  /** The boss beat the party this visit (out of rounds): no auto-start; a tap, or out after BOSS_WAIT. */
  bossLost?: boolean;
  stop: number; wait: number; offer: Offer | null;
  poi: PoiRef; entry: { p: V3; f: V3 };
  /** Towns: the stop being visited counts toward the route; linger; a tapped NPC to talk to next; speech bubble; time inside. */
  advance: boolean; talkTo: number | null; bubble: { at: Cell; lines: string[]; t: number; logged?: boolean } | null; time: number;
  cam: { ox: number; oy: number };
  /** Towns and castles: the three companions off on their own agendas; the walk back to the gate when leaving. */
  mates: Mate[] | null; regroup: { why?: Notice; t: number } | null;
  /** A long stay in a town with a lot to see (town-tour.ts): when the companions pick new
   *  things to do, and whether the party has gone to bed. */
  stay: { mix: number; night: boolean } | null;
  /** Seconds a town visit may run before the party heads out: longer while there are spots left to find. */
  visitMax: number;
  /** Towns: roofs over the buildings (lifted when the leader is inside), a smoothed camera (tiles), a note in the action bar. */
  roofs: Roof[] | null; camX: number; camY: number; follow: Follow; note: { text: string; t: number } | null;
  /** Dungeons: all four heroes on their own paths to the same goal (squad.ts); seconds on this goal. */
  squad: Squad | null; goalT: number;
  /** The last interior view transform (map tiles to screen), for battle staging. */
  view: { ox: number; oy: number; z: number; px: number; py: number; zk: number };
  /** A quest visit (quest-visit.ts): the steps that brought the party here and the people it walks to. */
  quest: QuestVisit | null;
  /** Town and castle life (town-life.ts): activities, secrets, folk, the crier, the rare merchant, castle decor. */
  life: Life | null;
  /** Inside a landmark (landmark-interior.ts): its aim reached (claimed); what claiming it this visit paid, for the moment outside. */
  hall: { done: boolean } | null;
  /** A castle, dungeon, cave...: not claimed yet, what the party does in here claims it (claimInside). */
  unclaimed: boolean;
}
/** What makes a town or castle visit lively (town-life.ts); rebuilt with each floor, nothing here is saved. */
interface Life {
  acts: Activity[]; secrets: Cell[]; folk: TownFolk[]; decor: Decor[];
  /** Towns: every stop there is (the floor's own list becomes this visit's walk: planTour). */
  sights?: Stop[];
  /** The rare merchant's stall today (null when not in town or already sold out here today). */
  rare: { at: Cell; prop: Cell; name: string } | null;
  /** The activity playing out: which, seconds in, the result, whether it has paid out, the last sound beat. */
  play: { k: number; t: number; res: ActivityResult; paid: boolean; beat: number } | null;
  /** Crier: seconds to the next shout, and which line is next. NPC emote: who, what, how long. */
  crierT: number; crierK: number; emote: { i: number; e: string; t: number } | null; emoteT: number;
  ctx: ChatCtx;
  /** Big castles (castle-gen.ts): the crypt fight playing out (foes rise at coffins, fall one by one), and
   *  the view from a tower top (seconds in, the line). */
  crypt?: { t: number; foes: { at: Cell; look: MonsterLook; fall: number; hit: number }[]; dur: number; paid: boolean; beat: number; /** Not the crypt: what the bar says when it is over. */ rest?: string } | null;
  view?: { t: number; dur: number; name: string } | null;
  /** Towns (town-venues.ts): the scene playing out at a venue, a feature or a person, a bubble at a time; its
   *  effect and where; what it pays (once, near the end). Where the hooded stranger stands today. */
  scene?: { beats: { at: Cell; text: string; t: number; who?: { name: string; role: string } }[]; k: number; t: number; fx?: string; fxAt: Cell; pay: (() => void) | null } | null;
  stranger?: Cell;
  /** Castle life (castle-life.ts): this visit's mysteries, effects and tally. */
  keep?: KeepVisit | null;
}
/**
 * A quest visit: the calls (quest steps) this place answers, who stands where (NPC indices on the
 * floor the cast was put on), who has been talked to, and whether the contact has been reached.
 */
interface QuestVisit {
  calls: QuestCall[]; floor: number; contact: number; local: number; extra: number; extraRole: 'healer' | 'merchant' | null;
  order: number[]; talked: number[]; done: boolean;
  /** Entered a dungeon already cleared, only for the quest: out again once the contact is reached. */
  only: boolean;
}
/** Optional module hook for castle NPCs (quests, jobs): replace a line, run an action on meeting. */
export interface InteriorHooks {
  /** Quests claimed so far: one opens each town's locked house (design §2.11). */
  questsDone?: () => number;
  talk?: (role: NpcRole, place: { id: string; kind: 'castle' | 'town'; name: string; regionId: number; ruler: string; npc: string }) => { line: string; action?: () => void } | null | undefined;
  /** Quest interiors (quest-visit.ts): the live quest steps a place answers (quests/engine.ts callsAt). */
  questCalls?: (placeId: string) => QuestCall[];
  /** The party reached the contact inside: complete those steps (quests/engine.ts completeInside). */
  questArrive?: (placeId: string) => QuestCall[];
  /** Places live quest steps point at, for walking in at the door. */
  questTargets?: () => { id: string; p: V3 }[];
}
interface Float { text: string; color: string; age: number; x: number; y: number }
interface Fx { element: Element; age: number }
interface Battle {
  /** [level-gap] A swat in passing (level-gap.ts): resolved the same tick, no victory pause. */
  swat?: boolean;
  /** The encounter; hp / max are the whole group's totals (the fight is won at 0). */
  foe: Target; hp: number; max: number; elapsed: number;
  /** [groups] Every member, leader first; KO'd members stay in the list with hp 0 (their turns are skipped). */
  foes: Member[]; archetypes: number[];
  /** [t399u] Caught by a faster monster: the foes take the first turn of round one. */
  ambush?: boolean;
  actions: number[]; swing: number[]; cast: number[];
  floats: Float[]; fx: Fx[]; flash: number; done: number;
  /** [jobs] damage dealt this fight (balance clamp, jobs/balance.ts): HP actually removed, splash included. */
  dealt: number;
  /** [groups] Rounds: actors in speed order (0..3 heroes, 4 + j foe j), next index, pause between rounds. */
  round: number; order: number[]; pos: number; pause: number;
  /** Sim seconds elapsed (rounds x sim seconds per round): the clamp, statuses and the time limits count this. */
  sim: number; roundSim: number;
  /** Seconds left of the wipe beat (every hero down) before the camp respawn starts. */
  wipe: number;
  /** Boss moves (combat.bossMove): turns taken, the last move (a wind-up is telegraphed a turn ahead), phase 2. */
  bossTurn: number; bossLast: BossMove | null; enraged: boolean;
}

const validVector = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(n => typeof n === 'number' && Number.isFinite(n)) && Math.hypot(...(v as number[])) > 0.5;

/** The Starforge shows from this far (tiles): twice as far as any castle. */
const FORGE_VIEW = 1500;

export class World {
  readonly ctx: Context;
  readonly planet: Planet;
  /** The view's chart (stream.ts WIN across, rebuilt in the background): the ground, trees, what is drawn. */
  readonly chart: Chart;
  /**
   * The party's walking chart (PLAN_WIN across, rebuilt at once as the old single chart was): routes,
   * line of sight, wander spots and the places the party heads for. Same cells, its own coordinates.
   */
  readonly walkChart: Chart;
  private readonly ground: ImageData;
  private readonly buffer: HTMLCanvasElement;
  private clock = 0;
  private nextEnemy = 1.5;
  private nextChest = 14;
  private enemy: Target | null = null;
  /** The chest the party is after; `site`: the place or stash it belongs to (chestSites.ts). */
  private treasure: { p: V3; tier: number; tapped?: boolean; site?: ChestSite } | null = null;
  /** Sites left behind (out of reach, walked away from): clock time until which they are not picked again. */
  private skipSites = new Map<string, number>();
  /** Stashes round the party (their props are drawn; refreshed with the chest scan). */
  private stashes: ChestSite[] = [];
  /** The unobtrusive "treasure nearby" cue: `seq` goes up once per newly spotted chest. */
  private cueSeq = 0;
  private cueLabel = '';
  private cueOf: object | null = null;
  get treasureCue() { return { seq: this.cueSeq, label: this.cueLabel }; }
  /** [fieldtap] What can be tapped this frame (screen boxes at the feet), tap ripples, hops, a wayside traveller and their words. */
  private tapBoxes: TapBox[] = [];
  private ripples: { x: number; y: number; t: number; color: string }[] = [];
  private hops: Record<string, number> = {};
  /** [fieldtap] Wayside folk: each lives at a fixed home by a place and potters about there (roadfolk.ts). */
  private folkOf: RoadFolk | null = null;
  private get folk() { if (!this.folkOf || this.folkSeed !== this.game.seed) { this.folkOf = new RoadFolk(this.game.seed, (q, b) => this.lively.homes(q, b)); this.folkSeed = this.game.seed; } return this.folkOf; }
  /** [lively] Wildflowers, farms by the towns and their folk (bigworld/ambient/): one per seed. */
  private livelyOf: Lively | null = null;
  private get lively() { if (!this.livelyOf || this.livelyOf.seed !== this.game.seed) this.livelyOf = new Lively(this.game.seed); return this.livelyOf; }
  private livelyView: LivelyView | null = null;
  private folkSeed = 0;
  /**
   * Ambient wildlife (wildlife.ts, Todd 2026-12-13): grazing flocks, deer, rabbits, ducks, birds, lizards.
   * Purely visual: ticked only from drawWorld (never in the background or an offline catch-up), never
   * in the party's footing (nearFeet), routes or the save.
   */
  private wildOf: Wildlife | null = null;
  private wildSeed = 0;
  private get wild() {
    if (!this.wildOf || this.wildSeed !== this.game.seed) { this.wildOf = new Wildlife(this.game.seed, (f, x, y) => this.chart.chunk(f, x, y)); this.wildSeed = this.game.seed; }
    return this.wildOf;
  }
  private readonly wildView: WildView = { face: 0, x: 0, y: 0, fx: 1, fy: 0, far: 40, behind: 6, spread: 0.55 };
  /** Last screen x of each pooled animal (facing from its motion on screen), and this frame's fireflies. */
  private readonly wildX = new Float32Array(64).fill(NaN);
  private readonly glows: { x: number; y: number; k: number; h: number }[] = [];
  private wildGlows = 0;
  /** Who is talking (their id), for the speech bubble. */
  private talker: string | null = null;
  /** GB-135: which way each town walker faces (party heroes, companions), from how it moves. */
  private readonly townFace = new FacingTracker();
  /** GB-135: wayside folk facings (screen space), and the left/right look each had last frame. */
  private readonly folkFace = new Map<string, { f: Facing; look: number }>();
  private talk: { name: string; lines: string[]; t: number; gift: boolean; logged?: boolean } | null = null;
  /** Where the speech bubble was last drawn (logical px) and when (performance.now()), for its flight into the talk log. */
  private saidRect: { x: number; y: number; w: number; h: number } | null = null;
  private said: { logged?: boolean } | null = null;
  private saidIn: Inside | null = null;
  private saidAt = 0;
  private battle: Battle | null = null;
  /** A chest (or a battle drop) being opened on screen; the reward is already granted (see reveal()). */
  private opening: { p: V3 | null; tier: number } | null = null;
  /** The look-around outside the hometown (bigworld/lookout.ts): the party stands still, the camera pans. */
  private lookout: Lookout | null = null;
  private readonly treasureReveal = new TreasureReveal();
  private revealQueue: { tier: number; chestTier: number; reward: TreasureReward; to: 'gear' | 'gold'; p: V3 | null; card?: ItemCard; held?: number }[] = [];
  /** The hold token of the reveal on screen (0: none): let in at once if the reveal is cancelled. */
  private revealHeld = 0;
  private rewardFloats: Float[] = [];
  /** Clock of the last discovery reward (XP_MINUTES.findGap). */
  private lastFind = -1e9;
  /** When the "too easy here" hint last showed (clock seconds; xphint.weakFoesHint), null = not yet this session. */
  private weakHintAt: number | null = null;
  private heroFloats: Float[] = [];
  /** Heroes who just levelled (levelFloat.ts), shown over their heads. */
  private levelUps: LevelUp[] = [];
  private levelAge = 0;
  private manualUntil = 0;
  /** Seconds of continuous drag steering (a long drag cancels "Walk there"). */
  private steerHeld = 0;
  /** The "Heading changed" note was shown during this drag (once per drag: t379u). */
  private steerNoted = false;
  /**
   * Steering hold (steerhold.ts): after a steer the party keeps to that heading for a few minutes of
   * game time, ignoring chests, wandering, folk, detours to camps and towns, and the story's walk.
   */
  private hold: SteerHold | null = null;
  /** How far (rad) the current drag has turned the party (a steer counts from STEER_MIN_TURN). */
  private dragTurn = 0;
  /** A drag made during a fight is no steer, not even its tail once the fight is over: it counts again after the finger lifts. */
  private dragSpent = false;
  private spawnCount = 0;
  private nextRegionCheck = 0;
  private moving = false;
  /** Boat state: target (at sea or not) and embark progress 0..1. */
  private boat = false;
  private boatT = 0;
  private nextWave = 0;
  /** The crew at work afloat (bigworld/deck.ts): the scene, eased each frame (bow yaw, lee side). */
  private deck: DeckScene | null = null;
  /**
   * Water traversal (2026-12-11, water.ts): the walking chart read as water kinds (land, shallow, lake,
   * ocean) and as walking tiles (deep water the party may not enter yet is blocked), rebuilt with the
   * chart or when a vehicle is unlocked; the vessel afloat; the eased wading depth (0 dry .. 1 waist).
   */
  private waterMap: WaterMap | null = null;
  private walkBuf: Uint8Array | null = null;
  private waterKey = '';
  private vessel: Vessel = 'ship';
  private wade = 0;
  private gateNoted = '';
  /** The airship in the air: where to, the phase (0 lift-off, 1 cruise, 2 landing), height 0..1, the
   *  landing (clear ground, airship.ts), the waypoints still ahead (round the storms) and whether the
   *  landing has been checked on the live chart. */
  private flight: { to: V3; name: string; phase: 0 | 1 | 2; alt: number; land?: V3; route: V3[]; checked?: boolean; retryAt?: number; idle?: boolean; manual?: boolean; viewReady?: boolean; zoomed?: boolean; back?: number; zoom?: number } | null = null;
  private nextFlyCheck = 0;
  /**
   * Ships and ports (ports.ts, Todd 2026-12-15): the sea trip planned for the current destination and
   * where the ship lies; the destination the walk found the sea in the way of, with its tries (ports.ts
   * seaOpts: sail anyway, the ship to the party, ashore by the destination); and the sea met on foot
   * without getting any closer (seaInWay waits SEA_PATIENCE s of that).
   */
  private sea: { key: string; plan: SeaPlan } | null = null;
  private sailForce: SeaTries | null = null;
  private seaHit: { id: string; t: number; best: number } | null = null;
  /** Across the water on foot (acrossOnFoot): the destination, the nearest the party got, and free seconds since. */
  private across: { id: string; best: number; secs: number } | null = null;
  /** The player is steering the ship (sail): the voyage's course waits until IDLE_AUTOPILOT after the last swipe. */
  private shipManual = false;
  /** A sea landmark the player tapped: the ship sails alongside it by `route`, then on with its voyage. `off`: how near it gets (tiles); `left`: seconds of sailing before it gives up. */
  private seaMark: { id: string; name: string; p: V3; route: V3[]; off: number; left: number } | null = null;
  /** Round landmarks and enemies in the water (seaway.ts). */
  private seaway = new Seaway();
  /** The way round the land ahead (pilot.ts): the search under way, and where the ship last looked. */
  private pilotRun: { route: V3[]; run: ReturnType<typeof pilotSteps>; hold: V3 | null } | null = null;
  private pilotAt: V3 | null = null;
  /** Seconds the live voyage has been held up by the coast (sail: then it looks for another way). */
  private sailHeld = 0;
  /** The planned airship trip (airship.ts planTrip) for the current destination and parking spot. */
  private trip: { key: string; plan: Trip } | null = null;
  /** A maker's talk and the vehicle reveal (vehicle-quests.ts), played in their town. */
  private vscene: { id: VehicleId; town: string; lines: string[]; line: number; t: number; phase: 'talk' | 'build' | 'reveal'; reveal: string; detail: string } | null = null;
  /** Pole of the intended great circle (pole x p = intended heading). */
  private pole: V3 = [0, 0, 1];
  private path: V3[] = [];
  private pathTarget: V3 | null = null;
  private pathAt = -99;
  /** Detours (t388u): which way round an obstacle (+1 / -1, 0 = none), since when, the closest the
   *  party has come to the goal meanwhile, and the stall watch (walking but getting nowhere). */
  private detourSide = 0;
  /** The course's route bends well away from the straight line (round the end of a range). */
  private bent = false;
  /** What the current route serves: the course (Walk there / free walking) or a side trip. */
  private pathFor: 'course' | 'side' = 'side';
  private detourSince = 0;
  private detourBest = Infinity;
  private detourFlips = 0;
  private stallAt = 0;
  private stallPos: V3 | null = null;
  private stallWalk = 0;
  private stalls = 0;
  private noWayFor = '';
  /** Landmark arrival moment (t400u) and where its card sits on screen this frame. */
  private arrival: Arrival | null = null;
  /** [npc-talk] The party stopped to talk to someone: camera in on them, their line, camera out. */
  private chat: TalkScene | null = null;
  /** [npc-talk] Who the party is walking over to; seconds spent walking to each person (all chases add up, so two folk the goal flips between still run out); folk it could not reach this session. */
  private npcChase: { id: string } | null = null;
  private npcTried = new Map<string, number>();
  private npcWalkAt = 0;
  /** [talk-zoom] The person the party is stepping over to ahead of a chest or a fight (NPC_NEAR). */
  private greeting: string | null = null;
  private npcUnreachable = new Set<string>();
  private arrivalAt: { x: number; y: number } | null = null;
  /** Steering without a break since before the arrival began. */
  private arrivalSteered = false;
  /** The landmark's spot and ground height, the party's own spot as it began, and each hero's spot in front of it (null: it stays put). */
  private arrivalSite: { p: V3; alt: number; from: V3; spots: (V3 | null)[] } | null = null;
  /** The ground point the view is centred on this frame: the party, except while an arrival looks round a landmark. */
  private viewP: V3 | null = null;
  /**
   * The look-around's pivot (fight-view.ts): 1 = the camera turns where it stands (a fight in Peaceful View), 0 = round
   * the party, or round the fight as it is staged (`fightRing`, fightCircle's; kept while the camera eases out).
   */
  private inPlace = 0;
  private fightRing: { c: number; r: number } | null = null;
  /** How the battle stage is seen while looking around; null in its own view. */
  private fightView: FightView | null = null;
  /** During an arrival: each hero's own facing, and where the landmark and the party stand on screen (drawProps). */
  private arrivalFace: Facing[] = ['up', 'up', 'up', 'up'];
  private shotBox: { x0: number; x1: number; y0: number; y1: number; d: number; w: number }[] = [];
  /** Scout camera (t419u): rise from the walking view to hilltop and bird's-eye, then hand over to the map. */
  readonly scout = new ScoutCam();
  /** The scout level the airship cruises at: where the player last left it in flight. */
  private airView = 1;
  /** The map's terrain as seen by the scout camera on its way to the map (drawMapGround). */
  private mapGround: { el: HTMLCanvasElement; ctx: CanvasRenderingContext2D; img: ImageData; px: Uint32Array } | null = null;
  /** Label candidates gathered while drawing the scout view this frame. */
  private scoutCands: LabelIn[] = [];
  /** The scout view's place labels as drawn: a tap on one is a tap on its place. */
  private labelMarks: World['marks'] = [];
  private courseAt = 0;
  private aim: V3 | null = null;
  private aimAt = 0;
  /** Long-range route (t388u): built a little each frame once a detour starts; followed while on. */
  private longRoute: LongRoute | null = null;
  /** The last long route: where it started and ended, and when (deadEnds). */
  private lastLong: { from: V3; tail: V3[]; t: number; back?: boolean } | null = null;
  /** Dead ends found on the way to `goal` (a long route that only led back): later plans keep off them (points, AVOID_R round each). */
  private deadEnds: { goal: V3; p: V3; until: number }[] = [];
  private longOn = false;
  /** The leg after the one being walked (updateLong), and how often a plan was begun again from further on. */
  private nextLeg: LongRoute | null = null;
  private longAgain = 0;
  private longWait = 0;
  private longBest = Infinity;
  /** Until when the course wants the long route (route.ts): the chart route climbs into a range. */
  private wantLong = -1;
  private longSince = 0;
  private nextDangerCheck = 0;
  private warnedRegion = -1;
  explorer: Explorer;
  private nextReveal = 0;
  /** Inside a castle or dungeon (design §2.10). */
  private inside: Inside | null = null;
  /** Camera up vector (parallel-transported) and the party's recent positions (followers walk on them). */
  private camUp: V3 | null = null;
  /** Tapped while looking around (lookTap): until then the camera keeps still while the party turns round to go where it faces. */
  private turnUntil = 0;
  /**
   * The party's body facing (Todd 2026-12-12, loose camera): it turns quickly to face where the party
   * walks (facing.ts, the law the camera itself used to follow); the camera follows it loosely (loosecam.ts),
   * and the heroes show their back, side or front by how it sits from the camera's screen-up.
   */
  private bodyUp: V3 | null = null;
  private readonly loose = looseCam();
  /** Looking around (lookaround.ts): turns and tilts what is drawn, never camUp or the heading. */
  private readonly look = new LookAround();
  /** The view turned with the look-around this frame. */
  private lookTurn = false;
  private marksYaw = 0;
  /** Last time the player dragged to steer (the camera follows a steer sooner). */
  private steerAt = -1e9;
  /** The heroes' on-screen facing on the overworld (spriteFacing, with its hysteresis). */
  private partyFace: Facing = 'up';
  private camClock = 0;
  /** Real horizon (design §3.2): heightfield cache, the cached terrain layer and what was drawn last. */
  // Chase camera (design §3.3).
  private readonly g3: Ground3D;
  private readonly hf: Heightfield;
  private zoom = 0;
  private zoomGoal = 0;
  private drawClock = 0;
  private h0 = -1;
  /** Altitude of the ground right under the party (tiles); in the airship the view (h0) needn't follow it. */
  private under = 0;
  private room = 1;
  private walkT = 0;
  /** [level-gap] The live walk multiplier in outgrown lands (level-gap.ts travelSpeed), eased. */
  private gapMul = 1;
  /** [level-gap] Next check for the "outgrown this area" nudge (clock seconds). */
  private nextGapHint = 0;
  /** [level-gap] The last foe swatted in passing (tests and the decision log). */
  private swatted: Target | null = null;
  /** How hard the party is climbing (0 level ground .. 1 a steep rise ahead), smoothed. */
  private climb = 0;
  /** How steep the ground under the party is (0 level .. 1 a mountainside), smoothed: it bunches up. */
  private steep = 0;
  /** Dust and pebbles kicked up while climbing (screen px, logical canvas). */
  private grit: { x: number; y: number; vx: number; vy: number; t: number; life: number; c: string; s: number }[] = [];
  private readonly spots: Spot[] = [];
  /** Each hero's own drift on top of the loose group (overworld). */
  private drift: Drift | null = null;
  /** Each hero steering round trunks and rocks on its own (sidestep.ts): visual offsets only. */
  private readonly sidestep = new Sidestep();
  /** The KO sled's crew (pullers, ropes, sled) steering round trunks and rocks as one rigid unit (haul.ts). */
  private readonly haulRig = new HaulRig();
  private readonly haulPose: HaulPose = { pullers: [], front: { x: 0, y: 0 }, tail: { x: 0, y: 0 } };
  /** Walking up to a chest or foe close by (seek.ts): the target, pace factor, and the sharp turn. */
  private seekTarget: V3 | null = null;
  private seekPace = 1;
  private seekSharp = false;
  /** Seconds the current chest has been within ARRIVE (seek.ts STUCK: reached anyway, never circled). */
  private treasureNear = 0;
  private treasureNearOf: unknown = null;
  private readonly feet: Obstacle[] = [];
  private readonly stepBase: Pt[] = [0, 1, 2, 3].map(() => ({ x: 0, y: 0 }));
  private readonly stepAt: Pt[] = [];
  /** Keeps the heroes on the party's side of a lava bank (lava-bank.ts). */
  private readonly lavaBank = new LavaBank();
  /** When the heroes' feet (stepAt) were last placed (clock), for the contact rule (contact.ts). */
  private stepAtT = -1;
  private readonly bodies: Obstacle[] = [];
  /** QA screenshots only: per-hero footstep trails in dungeons (null = off). */
  qaTrails: { x: number; y: number }[][] | null = null;
  private readonly heroAt: { x: number; y: number; d: number }[] = [];
  private perf = newQuality();
  private markList: SkyLandmark[] | null = null;
  private parkedHit?: { x: number; y: number; k: number };
  private marksAt = -9;
  private marks: { lm: { p: V3; name: string }; d: number; box: { x: number; y: number; w: number; h: number } }[] = [];
  private farPlaces: ChartPoi[] | null = null;
  /**
   * Towns and castles of the catalog in sight range (huge landmarks): laid out a chunk of ground per
   * frame ahead of time (gen.ts structureStep), drawn past the chart by Ground3D's far pass.
   */
  private structPlaces: (Place | StructPlace)[] = [];
  /** Sea landmarks past the chart (the chunks already made), for the same far pass. */
  private seaPlaces: Poi[] = [];
  /** Clock time of the next far layout step (farStructs): layouts take a share of frame time, not every frame. */
  private structNext = 0;
  private structFrames = new Map<string, { ex: V3; ey: V3; g00: number; g01: number; g11: number; det: number }>();
  /** 0 exploring .. 1 the battle staging has taken over the party and foes (eased); its linear clock. */
  private stageK = 0;
  private stageT = 0;
  /** Battle lane fade (lane.ts): props between the party and the foes fade out during a fight on the map. */
  private laneT = 0;
  /** Encounter spawns put off because the party was deep in a grove (prefer clearings). */
  private spawnWaits = 0;
  private lane: Box | null = null;
  /** Arena clear-out (arena.ts, t401u): props in and around the fight shrink and fade out, regrow as the party walks on. */
  private arenaT = 0;
  private arena: ArenaMask | null = null;
  /** Peaceful View's miniature stage this frame (null: fights are staged full size). */
  private mini: MiniStage | null = null;
  /** Forest fight backdrop (backdrop.ts, t415u): the ring of trees laid out for this fight, if any. */
  private ring: { trees: { v: V3; size: number; look: number }[]; flora: string } | null = null;
  /** Where the heroes last stood in the fight (screen px), so they walk back into formation from there. */
  private readonly lastStage: { x: number; y: number }[] = [];
  /** The map group's screen spots this frame, and the ones a starting fight eases its foes out of. */
  private foeMap: { x: number; y: number; k: number }[] = [];
  private foeFrom: { x: number; y: number; k: number }[] | null = null;
  /**
   * The ground each foe of a fight on the map stands on (fight-ground.ts): `at` is where it is now, easing to
   * `goal`; `k` its drawn size. Every frame their stage spots (side, fwd) follow from these. `scale`: the view it was laid out for.
   */
  private fightSpots: { of: Battle; peaceful: boolean; scale: number; slots: FoeSlot[]; foes: { at: V3; goal: V3; k: number; /** Its ground over the party's (tiles). */ rel?: number }[] } | null = null;
  /** The turn the view still has to make so the fight stands on good ground (radians). */
  private fightTurn = 0;
  /** Peaceful View's camera and fighters easing into a fight (0..1), as stageT does for a staged one. */
  private fightT = 0;
  /** Seconds of the victory hop left after a won fight on the map. */
  private victoryT = 0;
  private trail: V3[] = [];
  /** Wandering (design §3, rev 3): the current waypoint, recent ones (not revisited), a short pause on arrival. */
  private wander: { p: V3; label: string; feature: boolean; until: number } | null = null;
  private recentWander: V3[] = [];
  private wanderCount = 0;
  private pauseUntil = 0;
  private lastTownVisit = -1e9;
  /** Optional hooks for castle NPCs (quests and jobs modules). */
  interiorHooks: InteriorHooks = {};
  private lairBlock = new Map<string, number>();
  power = 0;
  region = -1;
  placeName = '';
  placeLevel = 0;
  /** On a landmass other than home's (the Sunlit Isles music). */
  private island = false;
  palette = 0;
  /** World events for optional modules (quests); see bigworld/events.ts. */
  readonly events = new EventBus();
  /** [jobs] Hero HP, statuses and job AI for fights (docs/jobs-design.md §5). */
  readonly jobs = new JobBattle();
  private seaTiles = 0;
  /** Resting at a campfire to recover HP, and the defeat/respawn sequence. */
  private resting = false;
  /** GB-137: the campfire rest up close (presentation only; recover() still runs the rest). */
  private readonly campScene = new CampScene();
  private defeat: { t: number; respawned: boolean; name: string; level?: number } | null = null;
  private farmShown = false;
  private arrived = new Map<string, number>();
  /** Optional heading bias from a module: a target point the autopilot drifts toward (drag overrides). */
  bias: V3 | null = null;
  /** Smoothed palette weights at the party (sky, fog, weather). */
  private amb = new Float32Array(BIOMES.length);
  private ambSnap = true;
  /** Weather and day/night (t389u: bigworld/weather.ts, sky.ts, precip.ts). */
  readonly weather = new WeatherState();
  private precip = new Precip(W, H);
  private light: DayLight = dayLightNow();
  /** The sun's elevation and compass bearing (rainbow.ts): the rainbow stands opposite it. */
  private sun: SunPos = sunPosition(this.light.hour, dayOfYear(new Date()));
  /** ?skydebug: print the sun, antisolar and view bearings over the sky. */
  private skyDebug = typeof location !== 'undefined' && new URLSearchParams(location.search).has('skydebug');
  private skyTint = [255, 255, 255];
  private moon = moonPhase(Date.now());
  /** How much wider than tall, in view px, a shape must be to look round (the view is stretched over the screen). */
  private round = 1;
  private nightSky = new NightSky(W, H, BASE);
  private sunDisc = new SunDisc(BASE);
  private lamps: { x: number; y: number; k: number }[] = [];
  private skyAt = -1;
  private forced: Forced = {};
  private precipTurn = 0;
  /** The camera's total turn (radians, + = right) and last compass bearing: the sky and air follow it. */
  private skyYaw = 0;
  /** [shadows] This frame's casting light (sun or the party's lights), the sprites that cast, the shadow layer. */
  private shadowLight: ShadowLight | null = null;
  private casters: Caster[] = [];
  private shadowLayer: HTMLCanvasElement | null = null;
  /** [lights] The party's lanterns and staffs 0..1, the light map canvas, and a staff's beam ahead (screen points). */
  private partyLv = 0;
  /** [lights] Where the party's lights were drawn last frame (a fight's ground is lit from these). */
  private lastLit: typeof litPoints = [];
  private lightMap: HTMLCanvasElement | null = null;
  private lastViewAz: number | null = null;
  /** Held biome for the music blend: hands over at mix 0.6, back below 0.4 (design §2.8). */
  private musicBiome = -1;
  private musicOther = 0;
  private musicMix = 0;
  /** Frozen last frame dissolving into the current view (design §2.8 rule 7). */
  private dissolve: { img: HTMLCanvasElement; t: number } | null = null;
  /** A place whose name a discovery toast just showed (so entering it doesn't repeat it). */
  private namedPlace = '';
  private blend = { a: 0, b: 0, t: 0 };
  private inTown = false;
  /** The town, port or castle the party stands in on the overworld (checkRegion), for the Enter button. */
  private townHere: ChartPoi | null = null;
  /** The dungeon whose gate the party stands at, if it can go in (door). */
  private gateHere: ChartPoi | null = null;
  private inPort = false;
  private inDread = false;
  private placeKey = '';
  /** Fast travel walk-out / arrival (design §2.8). */
  private travel: { id: string; port: boolean; region: number; name: string; p: V3; phase: 'out' | 'in'; t: number; palette: number; /** Gem travel: where it lands (gemtravel.ts). */ gem?: { land: V3 } } | null = null;

  constructor(canvas: HTMLCanvasElement, readonly game: Game, private readonly signals: Signals) {
    // 2x backing pixels under a base scale (projection.ts BASE): logical 180x320 drawing everywhere,
    // hi-res sprites drawn 1:1.
    canvas.width = W * BASE; canvas.height = H * BASE;
    this.ctx = canvas.getContext('2d')!;   // with alpha: nightsky.ts cuts the sky out of a frame while it is drawn
    this.ctx.setTransform(BASE, 0, 0, BASE, 0, 0);
    setBase(this.ctx, BASE);
    this.ctx.imageSmoothingEnabled = false;
    this.ground = this.ctx.createImageData(W, H);
    this.buffer = document.createElement('canvas');
    this.buffer.width = W;
    this.buffer.height = H;
    this.planet = planet(game.seed);
    this.chart = new Chart(game.seed, { background: true });
    this.walkChart = this.chart.companion({ size: PLAN_WIN, props: false });
    this.g3 = new Ground3D(this.ground);
    this.hf = new Heightfield(game.seed);
    try {
      this.airView = clamp(Math.round(Number(localStorage.getItem(AIR_VIEW_KEY))) || 1, 1, LEVEL.high);
    } catch { /* private mode */ }
    try { this.zoomGoal = this.zoom = clamp(Number(localStorage.getItem(ZOOM_KEY) ?? 0) || 0, ZOOM_CHASE, 1); } catch { /* private mode */ }
    const w = game.world;
    if (!w || !validVector(w.p) || !validVector(w.f)) {
      const at = placeForRegion(game.seed, Math.round(game.legacy?.region ?? 0));
      game.world = { p: at.p, f: at.f };
    } else {
      w.p = norm(w.p);
      w.f = tangent(w.p, w.f);
      rescueParty(game.seed, w);   // ground that became cliff (mountains pass 3) never traps the party
    }
    this.explorer = new Explorer(game.seed, game.world!);
    ensureCamps(game.seed, game.world!);   // castle camps: Hearth Camp is always a checkpoint
    // t381u: every armory the party knows of is on the Map (rumoured if not reached yet).
    for (let t = 1; t <= armoryState(game).known; t++) { const a = armoryOf(game.seed, t); if (a) this.explorer.addRumour(a.place.id); }
    const pole = game.world!.pole;
    this.pole = validVector(pole) ? norm(pole!) : norm(cross(this.pos, this.heading));
    game.world!.pole = this.pole;
    this.chart.rebuild(this.chartFocus());
    this.walkChart.rebuild(this.chartFocus());
    this.restoreTravel();
    this.checkRegion(true);
    // Closed the app inside an interior: resume at the start of that floor.
    const inside = game.world!.inside;
    if (inside) {
      game.world!.inside = undefined;
      // Towns and castles end when the app closes (design §2.11): back outside the gate.
      if (hallFor(game.seed, inside)) {
        // Inside a landmark: back at its door, and in again to finish what it came for (hallAgain).
        if (this.hallClaimed(inside.id)) delete game.world!.interiors?.[inside.id];
        else game.world!.hall = { id: inside.id, kind: inside.kind, name: inside.name, region: inside.region, p: inside.p };
        try { this.jump(norm(inside.entry.p), tangent(norm(inside.entry.p), inside.entry.f)); } catch (err) { console.error('could not leave the landmark', err); }
      } else if (inside.kind === 'town' || inside.kind === 'port' || inside.kind === 'shrine' || inside.kind === 'landmark' || (inside.kind === 'castle' && !castleOf(game.seed, inside.region)?.ruined)) {
        try {
          const out = walk(norm(inside.entry.p), tangent(norm(inside.entry.p), inside.entry.f), 2.5);
          this.jump(this.chart.blocked(out.p) ? norm(inside.entry.p) : out.p, tangent(norm(inside.entry.p), inside.entry.f));
          if (inside.kind === 'castle' && !this.explorer.known(inside.id)) this.claimAgain(inside.id);
          if (inside.stay) this.arrivedAt = { id: inside.id, until: this.clock + DEST_GRACE };
        } catch (err) { console.error('could not leave town', err); }
      } else {
        try {
          game.world!.p = norm(inside.entry.p); game.world!.f = tangent(game.world!.p, inside.entry.f);
          this.enterInterior(inside, inside.floor, true);
        } catch (err) { console.error('could not resume interior', err); this.inside = null; }
      }
    }
  }

  /** Inside a landmark or a natural cave (landmark-interior.ts). */
  get inHall() { return !!this.inside?.hall; }
  get pos(): V3 { return this.game.world!.p; }
  /** The chart is centred ahead of the party, where the chase camera looks (the party stays well inside it). */
  private chartFocus(): V3 {
    const p = this.game.world!.p, f = this.camUp ? tangent(p, this.camUp) : this.game.world!.f;
    return f.every(Number.isFinite) ? walk(p, f, 14).p : p;
  }
  get heading(): V3 { return this.game.world!.f; }
  get atSea() { return this.boat; }
  get intendedPole(): V3 { return this.pole; }

  get status() {
    const b = this.battle;
    if (this.defeat) return { label: 'The party has fallen…', battle: false, boss: false };
    if (this.resting) return { label: 'Resting at a campfire', battle: false, boss: false };
    if (b) return { label: b.wipe > 0 ? 'The party has fallen…' : this.battleLabel(b), battle: true, boss: b.foe.boss };
    const s = this.inside;
    if (s) {
      if (s.atBoss) return { label: `Tap to face ${this.bossName()}`, battle: false, boss: true };
      // The action bar shows the place and floor; the HUD label stays clear of the party and speech bubbles.
      return { label: '', battle: false, boss: false };
    }
    if (this.enemy?.boss) return { label: `${this.enemy.name} approaches`, battle: false, boss: true };
    if (this.opening) return { label: '', battle: false, boss: false };   // the reveal banner says it
    // A spotted chest gets no centre label (Todd: the "Treasure spotted" banner in the middle of the
    // screen was annoying). The chest glints and a marker bobs over it, and `treasureCue` drives a
    // small chip under the HUD that fades out on its own.
    if (this.talk) return { label: '', battle: false, boss: false };   // [fieldtap] keep the speech bubble clear
    return { label: '', battle: false, boss: false };
  }

  get peacefulView() { return !!this.game.peacefulView && !this.inside; }
  get fighting() { return !!this.battle; }
  /** [share] Who the party is fighting now (the leader, and how many foes), or null. */
  get foeInfo() {
    const b = this.battle;
    return b && !this.defeat ? { name: b.foe.name, count: b.foes.length, boss: !!b.foe.boss } : null;
  }
  /** [analytics] Where the party is (cross-player zone key: analytics/metrics.zoneKey). */
  get analyticsWhere() {
    const r = this.planet.regions[this.region];
    return { palette: this.palette, danger: this.placeLevel, home: r?.level === 0, sea: this.boat || !!r?.sea, inside: this.inside ? this.inside.poi.kind : null };
  }
  /** [analytics] Camera mode: chase | wide | hill | bird | map | interior. */
  get cameraMode() {
    if (this.inside) return 'interior';
    const s = this.scout.stop;
    return s !== 'walk' ? s : this.zoomGoal > 0.5 ? 'wide' : 'chase';
  }

  /** [groups] The encounter pill: who is still standing, counted by kind (a boss keeps its name, with how many stand). */
  private battleLabel(b: Battle) {
    if (b.bossLast === 'windup') return `${b.foes[0]?.name ?? b.foe.name} gathers power!`;
    const n = b.foes.length;
    if (n <= 1) return b.foe.name;
    // As shown on screen: a foe counts as down once its knockout plays.
    const great = b.foe.name.startsWith('Great ');
    const up = b.foes.flatMap((m, j) => !foeStanding(b, j) ? [] : [j === 0 && great ? `Great ${m.name}` : m.name]);
    if (b.foe.boss) return up.length < n && up.length > 0 ? `${b.foe.name} · ${up.length} left` : b.foe.name;
    return countByKind(up) || b.foe.name;
  }
  /** True while a chest is being opened on screen (a tap calls skipReveal()). */
  get revealing() { return this.treasureReveal.busy; }
  skipReveal() { this.treasureReveal.skip(); }

  /** Clear encounters (after travel or a region unlock). */
  reset() {
    this.enemy = null;
    this.treasure = null;
    this.folk.clear(); this.talk = null; this.wildOf?.clear();
    this.battle = null;
    this.jobs.end(this.game); // [jobs]
    this.treasureReveal.cancel();
    this.opening = null;
    // The cancelled reveals' gold shows at once (its coins will never land).
    for (const t of [this.revealHeld, ...this.revealQueue.map(r => r.held ?? 0)]) if (t) this.signals.unhold?.(t);
    this.revealHeld = 0;
    this.revealQueue = [];
    this.nextEnemy = this.clock + LULL_ARRIVE;
  }

  /** After the save moved the party (offline walk, time skip): rebuild around the new spot. */
  resync() {
    this.campScene.abort();   // GB-137: a rest done offline or skipped over has no cutscene
    // Todd 2026-12-13: back after a while, the splash still showed the old rain and the game then eased
    // from it into the new place's weather (clear, then snow). The weather is the place's weather now.
    this.weather.snap();
    const w = this.game.world!;
    if (this.chart.toChart(w.p) && angle(w.p, this.chart.anchor) * RADIUS < 8 && this.pole === w.pole) return;
    // The offline walk wrote fog/journal into the save: reload them before revealing more.
    this.explorer = new Explorer(this.game.seed, w);
    // Its long coarse strides know no rivers or lava (baseTerrain): never left standing in either.
    rescueParty(this.game.seed, w, true);
    this.relocate(w.p, w.f, true);
  }

  /** Teleport (fast travel / v1 map). Keeps fog, journal and found places. */
  jump(p: V3, f: V3) {
    this.relocate(p, f, false);
  }

  private relocate(p: V3, f: V3, resume: boolean) {
    const w = this.game.world!;
    w.p = p; w.f = tangent(p, f);
    this.camUp = w.f;   // land facing the way on (no turn-in-place after a warp or a doorway)
    this.bodyUp = w.f; looseReset(this.loose); this.partyFace = 'up';   // a warp snaps the loose camera too
    this.pole = norm(cross(w.p, w.f));
    w.pole = this.pole;
    this.path = [];
    this.trail = []; this.wander = null;
    if (this.inside) { this.inside = null; this.game.world!.inside = undefined; }
    this.chart.rebuild(this.chartFocus());
    this.walkChart.rebuild(this.chartFocus());
    this.sea = null; this.seaHit = null; this.dockNear = null;
    // Only a teleport abandons a crossing. Offline travel already saved the remaining route.
    if (!resume) {
      if (w.voyage) { w.ship = { ...w.voyage.from }; w.voyage = undefined; this.waterKey = ''; }
      if (this.flight) {
        const land = this.flight.land ?? this.pos;   // (a planned landing is not checked on the full terrain until the ship comes in)
        w.airship = { p: landingBy(this.game.seed, land, w.vehicles) ?? p };
      }
      w.flight = undefined;
    }
    this.restoreTravel();
    this.sidestep.reset(); this.haulRig.release(); this.shove = null;
    this.over = null; this.endDetour();   // plans from where the party was
    this.reset();
    this.checkRegion(true);
    this.ambSnap = true;
    this.explorer.reveal(p, this.tileSource);
  }

  /** Why a warp to `id` cannot start right now, or null if it can (the Map / quest board toast it). */
  warpBlocker(id: string): string | null {
    const e = this.travelEntry(id);
    if (!e) return isCampId(id) ? 'Reach a camp first: walk there to make it a checkpoint.' : 'You can only warp to places you have visited.';
    if (e.kind !== 'town' && e.kind !== 'port' && e.kind !== 'castle' && e.kind !== 'camp') return 'Only towns, ports, castles and camps can be warped to. Walk there instead.';
    if (this.travel) return 'Already warping. Hold on a moment.';
    if (this.inside) return `Leave ${this.inside.plan.name} first: warps start from the overworld.`;
    if (this.battle) return 'Not during a battle. Finish the fight first.';
    return null;
  }

  /** A warp target: a journal place, or an unlocked castle camp (its journal line may have aged out). */
  private travelEntry(id: string): { id: string; kind: PoiKind; name: string; region: number; p: V3 } | null {
    if (isCampId(id)) {
      const c = campUnlocked(this.game.world!, id) ? campById(this.game.seed, id) : undefined;
      return c ? { id: c.id, kind: 'camp', name: c.name, region: c.region, p: c.p } : null;
    }
    return this.explorer.journal.find(x => x.id === id) ?? null;
  }

  /** The unlocked castle camp the party is standing at (within CAMP_REACH tiles), or null. */
  get campHere(): Camp | null {
    if (this.inside || this.travel) return null;
    const c = campAt(this.game.seed, this.pos);
    return c && campUnlocked(this.game.world!, c.id) ? c : null;
  }
  /** The free warp from the camp the party is at: the next-easier unlocked camp (camps.ts fallbackCamp), or null. */
  get campFallback(): Camp | null {
    const c = this.campHere;
    return c ? fallbackCamp(this.game.seed, this.game.world!, c.id) : null;
  }
  /** Take the camp's free warp (no gems: it only ever goes to an easier camp). False when there is none. */
  freeWarp() {
    const to = this.campFallback;
    if (!to || this.warpBlocker(to.id)) return false;
    return this.fastTravel(to.id);
  }

  emergencyEscapeBlocker(): string | null {
    if (this.inside) return 'Head back outside first.';
    if (this.aboard || this.flight) return 'Land first to use Emergency escape.';
    if (this.battle || this.defeat || this.travel || this.resting || this.campScene.shown
      || this.opening || this.vscene || this.arrival || this.chat || this.lookout) return 'Wait for the current activity to finish.';
    return null;
  }

  /** Return to a known checkpoint without passing through the terrain that trapped the party. */
  emergencyEscape(): Camp | null {
    if (this.emergencyEscapeBlocker()) return null;
    const w = this.game.world!, from = this.pos;
    const last = w.lastCamp && campUnlocked(w, w.lastCamp) ? campById(this.game.seed, w.lastCamp) : undefined;
    const camp = last ?? campById(this.game.seed, HEARTH_ID);
    if (!camp) return null;

    this.clearDestination();
    this.endHold('emergency escape');
    this.manualUntil = 0;
    this.endDetour(); this.healGoal = null; this.campDetour = null; this.seekTarget = null;
    this.stuckLevel = 0; this.stuckRef = this.stuckLong = null; this.unstuck = null;
    this.noWayFor = '';
    this.jump(camp.p, angle(camp.p, from) * RADIUS > 1 ? bearingTo(camp.p, from) : tangent(camp.p, w.f));
    return camp;
  }

  /** Why Hurry (gems skip travel time) cannot run right now, or null if it can. */
  hurryBlocker(): string | null {
    if (this.inside) return `Leave ${this.inside.plan.name} first: Hurry works on the road.`;
    if (this.travel) return 'Already warping. Hold on a moment.';
    if (this.battle) return 'Not during a battle. Finish the fight first.';
    return null;
  }

  /** Why gem travel (gemtravel.ts) cannot start right now, or null if it can. */
  gemTravelBlocker(): string | null {
    return gemTravelBlocker({ battle: !!this.battle, defeat: !!this.defeat, travel: !!this.travel, inside: this.inside?.plan.name ?? null, vscene: !!this.vscene });
  }
  /** Gem travel's plan from here to `to` (landing, what it skips, the price), or why it cannot go. */
  planGemTravel(to: V3, name: string, id = '') {
    return planGemTravel(this.game.seed, this.pos, to, name, { vehicles: this.game.world!.vehicles, arrive: approachTiles(this.game.seed, id) });
  }
  /**
   * Gem travel (Todd, 2026-12-11): the same walk-out and fade as a warp, then the party lands at
   * plan.land and walks the last stretch in (the place becomes the Walk there destination, so arriving
   * is what walking would do). Ends the current walk, exploring and any detour; heals nobody (the KO'd
   * stay on the sled); a parked airship stays parked, one in flight sets down at its landing (jump()).
   * The caller has checked the blocker and takes the gems. False when it cannot start.
   */
  gemTravel(dest: { id: string; name: string; p: V3 }, plan: { land: V3 }) {
    if (this.gemTravelBlocker()) return false;
    const w = this.game.world!;
    w.explore = undefined;
    const back = w.dest?.id === dest.id ? w.dest.back : undefined;
    w.dest = { id: dest.id, name: dest.name, p: dest.p, ...(back ? { back } : {}) };
    this.healGoal = null; this.campDetour = null; this.noWayFor = '';
    this.enemy = null; this.treasure = null; this.folk.clear(); this.talk = null; this.wildOf?.clear();
    const reg = regionAt(this.game.seed, plan.land);
    this.travel = { id: dest.id, port: false, region: reg, name: dest.name, p: dest.p, phase: 'out', t: 0, palette: this.planet.regions[reg]?.palette ?? this.palette, gem: { land: plan.land } };
    this.signals.sound('region');
    return true;
  }

  /** Free fast travel to a discovered town or port: walk out, fade, arrive walking in (design §2.8). */
  fastTravel(id: string) {
    const e = this.travelEntry(id);
    if (!e || this.warpBlocker(id)) return false;
    // Arriving in town does not re-trigger its rest bonus.
    this.explorer.mark(id, Date.now());
    this.enemy = null; this.treasure = null; this.folk.clear(); this.talk = null; this.wildOf?.clear();
    this.travel = { id: e.id, port: e.kind === 'port', region: e.region, name: e.name, p: e.p, phase: 'out', t: 0, palette: this.planet.regions[e.region]?.palette ?? this.palette };
    this.signals.sound('region');
    return true;
  }


  /**
   * "Walk there" (design §11.6): set a destination the party walks to on its own, live and offline,
   * re-aiming as it goes, until it arrives. `id` is a catalog place id or a journal id.
   */
  walkTo(id: string, name: string, target: V3) {
    this.game.world!.explore = undefined;   // "Go here" ends any exploring
    this.game.world!.dest = { id, name, p: target };
    this.headToward(target, name, true);
  }

  /** The current "Walk there" destination, if any. */
  get destination() { return this.game.world!.dest ?? null; }

  /** Drop the destination (drag steering, a tap elsewhere, or arrival), and any exploring. */
  clearDestination() { this.game.world!.dest = undefined; this.game.world!.explore = undefined; }

  // ---- Explore mode (2026-12-10): roam an area until most of it is charted, then rest there ----

  /** "Explore this area": the party roams the area round `c` on its own, live and offline. */
  exploreArea(c: V3) {
    const w = this.game.world!, reg = regionAt(this.game.seed, c);
    const name = this.planet.regions[reg]?.name || 'the wilds';
    const before = w.dest && !w.dest.id.startsWith('explore') && w.dest.id !== EXPLORE_GO ? w.dest : undefined;
    w.explore = newExplore(c, name, reg);
    if (before) w.explore.after = structuredClone(before);
    w.dest = undefined;
    this.noWayFor = '';
    this.exploreNext(true);
    if (w.explore && !w.explore.done) {
      const far = angle(this.pos, c) * RADIUS > w.explore.r;
      // Far off: the first leg is the trip there, a journey like Go Here (ETA bar, Hurry, the long
      // offline road); exploring starts where it ends (exploremode.ts EXPLORE_GO).
      const first = w.dest as { id: string } | undefined;   // set by exploreNext (TS narrowed it to undefined above)
      if (far && first?.id === `explore:${w.explore.n}`) first.id = EXPLORE_GO;
      this.signals.toast({ title: `Exploring ${name}`, detail: `${far ? 'The party heads there, then roams' : 'The party roams'} the area until most of it is charted, then carries on with its quest. It keeps going while you are away. Drag to stop.`, tone: 'region' });
    }
  }
  /** The area being explored (or just explored, while the party rests there), if any. */
  get exploring() { return this.game.world!.explore ?? null; }
  /** The Stop button. */
  stopExplore() {
    const w = this.game.world!;
    w.explore = undefined;
    if (w.dest?.id.startsWith('explore')) w.dest = undefined;
  }
  /** What the waypoint picker needs to know: the fog, the ground, the places not yet visited. */
  exploreEnv(): ExploreEnv {
    const ex = this.explorer, chart = this.walkChart;
    return {
      seen: p => { const t = tileOf(p); return !!ex.cell(t.face, t.i, t.j); },
      passable: p => { const t = chart.globalTile(p).tile; return !chart.partyBlocked(p) && !WATER[t]; },
      pois: chart.pois.filter(q => !ex.known(q.id) && !this.hallLeft(q.id)).map(q => q.p),
      rnd: Math.random,
    };
  }
  /** Share of the area seen so far (0..1). */
  exploreCoverage() { const st = this.exploring; return st ? coverage(st, this.exploreEnv()) : 0; }
  /** At a waypoint (or setting out): the next one, or the area is done: pay, and rest at its heart. */
  private exploreNext(first = false) {
    const w = this.game.world!, st = w.explore;
    if (!st) return;
    const q = advanceExplore(st, this.pos, first ? null : w.f, this.exploreEnv(), Date.now());
    if (q) { this.setDestination({ id: `explore:${st.n}`, name: st.name, p: q }); this.path = []; return; }
    this.payExplore();
    this.leaveExplored();
  }
  /** Explored and paid: on to the walk the party was on before (exploreDone), or the quests' next place. */
  private leaveExplored() {
    const w = this.game.world!, st = w.explore;
    if (!st?.done) return;
    if (!w.dest || w.dest.id.startsWith('explore') || w.dest.id === EXPLORE_GO) exploreDone(w);
    w.explore = undefined;
    this.path = []; this.wander = null;
    this.decide('dest', `explored ${st.name}: ${w.dest ? `on to ${w.dest.name}` : 'on with the quests'}`);
  }
  /** The reward for an explored area, once (live; an area finished while away is paid on return). */
  private payExplore() {
    const st = this.game.world!.explore;
    if (!st?.done || st.paid) return;
    st.paid = 1;
    const gold = liveGold(this.game, chestGold(this.game, 3));
    earnGold(this.game, gold, 'explore_map');
    this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0, x: 0, y: 0 });
    this.signals.sound('victory');
    this.signals.toast({ title: 'Area explored', detail: `${st.name}: ${st.pct ?? 85}% charted. A cartographer buys the map for ${format(gold)} gold. The party rests here.`, tone: 'region' });
    this.signals.save();
  }

  /**
   * Set (or clear) the destination quietly: the main story steers this way (design §12.2), with
   * `then` naming the places to walk on to after this one (live and offline).
   */
  setDestination(d: { id: string; name: string; p: V3; story?: boolean; hold?: boolean; armory?: number; vehicle?: VehicleId; then?: { id: string; name: string; p: V3; hold?: boolean; armory?: number; vehicle?: VehicleId }[]; back?: Dest } | null) {
    const w = this.game.world!;
    if (!d) { if (w.dest) this.decide('dest', `walk to ${w.dest.name} cleared`); w.dest = undefined; w.explore = undefined; return; }
    // Inside the very place (Todd 2026-12-13: "→ The Whispering Crypt · under a minute" on its third
    // floor): it is reached; the quest steps it again once the party is back outside, if still needed.
    if (this.inside && d.id === this.inside.plan.id) { if (w.dest?.id === d.id) w.dest = undefined; return; }
    if (!d.id.startsWith('explore')) w.explore = undefined;   // another walk (a quest's Go) ends exploring
    const fresh = w.dest?.id !== d.id;
    w.dest = { id: d.id, name: d.name, p: d.p, ...(d.story ? { story: true } : {}), ...(d.hold ? { hold: true } : {}), ...(d.armory ? { armory: d.armory } : {}), ...(d.vehicle ? { vehicle: d.vehicle } : {}), ...(d.then?.length ? { then: d.then.map(t => ({ ...t })) } : {}), ...(d.back ? { back: d.back } : {}) };
    if (fresh) {
      const p = this.pos;
      this.decide('dest', `walk to ${d.name} (${d.id}${d.story ? ', story' : ''}) ${(angle(p, d.p) * RADIUS).toFixed(0)} tiles, at ${this.dlogAt(d.p)}`);
      this.pole = norm(cross(p, tangent(p, [d.p[0] - p[0], d.p[1] - p[1], d.p[2] - p[2]])));
      w.pole = this.pole;
      this.path = [];
    }
  }

  /**
   * Point the intended heading along the great circle toward a place ("Head there"). `hold`: a steer
   * on the field (a tap on the far ground; at sea or in the air, a landmark): the party holds that heading for a while
   * (steerhold.ts), to the place itself when `hold.to` is set (`hold.sea`: the id of a landmark the ship can sail to). Any other call (the Map, a quest's Go,
   * a landmark tapped on foot: tapWalk) is a new order and ends a steering hold.
   */
  headToward(target: V3, name: string, keepDest = false, hold?: { to?: boolean; sea?: string }) {
    // At sea a tap on the view turns the ship; the voyage and its destination stay.
    if (hold && this.aboard) {
      const w = this.game.world!;
      if (!WATER[this.chart.tileAt(w.p)]) return;   // still casting off
      if (hold.sea && this.sailTo(hold.sea, name, target)) return;
      this.steerShip(tangent(w.p, [target[0] - w.p[0], target[1] - w.p[1], target[2] - w.p[2]]));
      this.signals.toast({ title: `Heading for ${name}`, detail: `The ship holds this way for a moment, then sails on to ${w.voyage!.name}.` });
      return;
    }
    if (!keepDest) this.clearDestination();
    const p = this.pos;
    const f = tangent(p, [target[0] - p[0], target[1] - p[1], target[2] - p[2]]);
    this.pole = norm(cross(p, f));
    this.game.world!.pole = this.pole;
    this.path = [];
    this.manualUntil = 0;
    if (hold) {
      const replaces = !!this.hold;
      this.hold = newHold(this.pole, hold.to ? target : undefined, hold.to ? name : undefined);
      this.endDetour();
      this.decide('hold', `tapped toward ${name}: hold the heading ${holdView(this.hold, p, this.planet.spawn).dir}${hold.to ? ' until there' : ''}${replaces ? ' (replaces the last steer)' : ''}`);
      this.signals.toast({ title: `Heading for ${name}`, detail: 'The party keeps this way for a few minutes. Tap the party to let it roam again.' });
      return;
    }
    if (this.hold) this.endHold(`new course for ${name}`);
    const dest = this.game.world!.dest;
    const eta = dest ? formatEta(etaSeconds(this.game.seed, p, target, 32, partyLevel(this.game))) : '';
    this.signals.toast({ title: `Heading for ${name}`, detail: dest ? `${eta} at idle pace, fights included.${dest.back ? ` Then back on the way: ${queued(dest)[0]}.` : ''} The party keeps walking while you are away. Drag to change course.` : 'The party will walk there on its own. Drag to change course.' });
  }

  /** The steering hold for the indicator (main.ts), or null when the autopilot is in charge. */
  get steerHold(): (HoldView & { rel: number }) | null {
    if (!this.hold || this.inside) return null;
    // rel: the held way on screen (radians clockwise from straight up, the way the chase camera looks).
    const p = this.pos, up = this.viewUp, right = norm(cross(up, p)), fi = norm(cross(this.hold.pole, p));
    return { ...holdView(this.hold, p, this.planet.spawn), rel: Math.atan2(dot(fi, right), dot(fi, up)) };
  }

  /** Let go of the held heading (a tap on the party or on the indicator): the autopilot takes over now. */
  cancelSteerHold(): boolean {
    if (!this.hold) return false;
    this.endHold('let go by the player');
    this.heroFloats.push({ text: 'Exploring again', color: '#fff6c2', age: 0, x: 0, y: -12 });
    return true;
  }

  /** The hold is over: chests, wandering, folk and the story's walk take over again at once. */
  private endHold(why: string) {
    if (!this.hold) return;
    this.hold = null;
    this.manualUntil = 0;
    this.path = []; this.aim = null;
    this.endDetour();
    this.decide('hold', `heading released: ${why}`);
  }

  get tileSource() {
    return { tileAt: (q: V3) => this.chart.tileAt(q), paletteAt: (q: V3) => this.chart.paletteAt(q) };
  }

  /** Local (side, forward) offset in tiles from the party to a surface point. */
  local(q: V3) {
    const p = this.pos, f = this.heading, r = rightOf(p, f);
    const d: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    return { side: dot(d, r) * RADIUS, fwd: dot(d, f) * RADIUS };
  }

  /** Surface point at a local (side, forward) offset from the party. */
  ahead(fwd: number, side = 0): V3 {
    const p = this.pos, f = this.heading, r = rightOf(p, f);
    return norm([
      p[0] + (f[0] * fwd + r[0] * side) / RADIUS,
      p[1] + (f[1] * fwd + r[1] * side) / RADIUS,
      p[2] + (f[2] * fwd + r[2] * side) / RADIUS,
    ]);
  }

  private checkRegion(quiet = false) {
    const bl = regionBlend(this.game.seed, this.pos);
    this.blend = bl;
    // Hysteresis: leave the current region only once it is clearly behind (mix toward it < 0.4).
    const id = quiet || this.region < 0 || bl.b !== this.region || bl.t < 0.4 ? bl.a : this.region;
    const town = this.walkChart.pois.find(q => (q.kind === 'town' || q.kind === 'port' || (q.kind === 'castle' && !castleOf(this.game.seed, q.region)?.ruined)) && (angle(q.p, this.pos) * RADIUS < 7 || this.withinWalls(this.pos, q.id)));
    // Passing over a town in the airship is not being in it (the flight theme keeps playing).
    this.inTown = !!town && !this.flight;
    this.townHere = this.inTown ? town! : null;
    this.gateHere = this.flight ? null : this.walkChart.pois.find(q => ENTERABLE.has(q.kind) && q.kind !== 'castle' && (q.id === STARFORGE_ID || !this.game.world!.interiors?.[q.id]?.b)
      && (angle(q.p, this.pos) * RADIUS < (q.id === STARFORGE_ID ? FORGE_DOOR : 7) || this.withinWalls(this.pos, q.id))) ?? null;
    this.inPort = !this.flight && town?.kind === 'port';
    // Castle camps within a day or so of walking are heard of (on the Map as rumours) until reached.
    for (const c of campsNear(this.game.seed, this.pos, CAMP_HEAR)) this.explorer.addRumour(c.id);
    this.checkCampDetour();
    this.inDread = dread(this.game.seed, this.pos) > 0.3;
    this.placeLevel = danger(this.game.seed, this.pos, this.planet.spawn);
    // ponytail: islands count only once the sea grid exists (built by the first sea trip, which is how
    // islands are reached); before that every shore reads as the home continent.
    const seed = this.game.seed;
    this.island = !this.boat && seaGridReady(seed) && (() => { const l = landOf(seed, this.pos); return l >= 0 && l !== landOf(seed, this.planet.spawn); })();
    this.power = partyPower(this.game);
    this.game.level = encounterLevel(this.placeLevel, this.power);
    this.game.land = this.placeLevel;   // XP is measured against the lands' own level (economy.xpFoeLevel)
    if (this.farmShown && !farming(this.game.world!, this.power)) {
      this.farmShown = false;
      this.signals.toast({ title: 'Stronger!', detail: 'The party heads for the frontier again.', tone: 'level' });
    }
    if (id === this.region) return;
    this.region = id;
    const reg = this.planet.regions[id];
    this.placeName = reg.name;
    this.palette = reg.palette;
    if (!quiet) this.events.emit('region_entered', { regionId: id, name: reg.name, biome: familyOf(reg.palette), sea: reg.sea, level: reg.level });
    if (!quiet) {
      this.signals.toast({ title: reg.name, detail: `${reg.sea ? 'Open sea' : 'New lands'} · Lv ${displayLevel(reg.level)}`, tone: 'region' });
      this.signals.region();
    }
  }

  update(dt: number, steer: number) {
    const g = this.game;
    const w = g.world!;
    this.clock += dt;
    this.readAhead();
    this.dragSpent = !!steer && (this.dragSpent || !!this.battle);
    if (this.dragSpent) steer = 0;
    // GB-137: a live rest on the open map zooms in on the campfire (never inside, in a fight, a fall, afloat or aloft).
    this.campScene.update(dt, this.resting, !this.inside && !this.battle && !this.defeat && !this.boat && !this.flight && !this.vscene && !this.travel && !this.opening, this.game.seed);
    if (this.dissolve && (this.dissolve.t += dt) >= DISSOLVE) this.dissolve = null;
    // Treasure reveal (presentation only; the reward is already granted): the party waits for it.
    if (this.opening && !this.treasureReveal.update(dt)) this.nextReveal_();
    // Held chest gold (signals.hold): while reveals really play, keep their holds alive; the HUD's
    // timeout backstop then only fires if the world stops advancing them (slow frames slow game time).
    if (this.opening && this.signals.touchHold) for (const t of [this.revealHeld, ...this.revealQueue.map(r => r.held ?? 0)]) if (t) this.signals.touchHold(t);
    const focus = this.chartFocus();
    this.walkChart.update(focus);
    // The next chart is built in the frame's spare time: 3 ms on top of a frame already near its limit dropped it,
    // about one frame in eight on a walk (Todd 2026-12-27).
    // (The airship crosses it in under two seconds: there it always gets its time, or it ends in one long frame.)
    this.chart.update(focus, this.flight ? 5 : this.inside || !(this.perf.peak > FRAME_LO) ? BUILD_MS : 1);
    // A landmark to go into, held off by a fight or a rest at its door: the wait for it does not run out meanwhile.
    if (this.arrivedAt && this.clock < this.arrivedAt.until && (this.battle || this.resting) && this.poiHall(this.arrivedAt.id)) this.arrivedAt.until += dt;
    if (this.defeat) { this.updateDefeat(dt); return; }
    if (this.inside) { if (this.arrival) this.endArrival(); this.updateInside(dt); return; }
    if (!steer) this.arrivalSteered = false;
    if (this.arrival?.shot) {
      // A new drag: the player wants to be off. One still held from steering up to the landmark is no such wish.
      if (steer && !this.arrivalSteered) this.skipArrival();
      steer = 0;   // the party stands until the view is back on it
    } else this.arrivalSteered = !!steer;
    this.updateArrival(dt);
    this.updateChat(dt);
    if (!w.vehicles?.m) this.migrateVehicles();
    this.syncShip();
    if (this.vscene) this.updateVehicleScene(dt);
    // Scout camera (t419u): a fight brings it down; past bird's-eye it asks main.ts for the map.
    this.scout.home = this.flight ? this.airView : 0;
    this.scout.step(dt, { battle: !this.peacefulView && (!!this.battle || !!this.arrival || !!this.chat || !!this.vscene), steering: !!steer });
    if (this.scout.takeMap()) this.signals.scoutMap?.();
    if (this.lookout) { this.updateLookout(dt); return; }
    if (this.clock >= this.nextRegionCheck) {
      this.nextRegionCheck = this.clock + 0.5; this.checkRegion();
      this.checkGapHint();
      // Explore mode: an area finished while away is paid now; a resting party keeps its spot.
      const st = w.explore;
      if (st?.done) { if (!st.paid) this.payExplore(); this.leaveExplored(); }
      else if (st && !w.dest) this.exploreNext();
    }
    this.updateAmbient(dt);
    this.updateTravel(dt);

    const stop = w.dest?.stop;
    if (stop?.walk !== undefined) {
      // Still on the way to the tapped place: the stop's own time starts there, or where the way ran out.
      if (!this.flight && !steer && this.canBoard() && (stop.walk -= dt) <= 0) { this.decide('dest', `no way found to ${w.dest!.name}: exploring here`); this.advanceDest(w.dest!); }
    } else if (stop && !this.flight && !steer && this.canBoard() && (stop.seconds -= dt) <= 0) {
      if (!this.returnToAirship()) this.setDestination(stop.onward);
    }

    let turnBy = 0;
    if (!steer) { this.steerHeld = 0; this.steerNoted = false; }
    // Steering hold: counts down in game time, paused while the party is held up (a fight, a chest
    // reveal, a campfire); a hold toward a tapped place ends there. Fast travel or the airship end it.
    const hold = this.hold;
    if (hold && !steer) {
      if (this.travel || this.flight || this.vscene) this.endHold('the party set off another way');
      else {
        const there = !!hold.to && angle(hold.to, w.p) * RADIUS < HOLD_ARRIVE;
        if (there) this.endHold(`reached ${hold.name ?? 'the spot'}`);
        else if (!tickHold(hold, dt, !!this.battle || !!this.arrival || !!this.opening || this.resting || this.campScene.shown)) this.endHold('the held heading ran out');
      }
    }
    if (steer && !this.flight && !this.aboard) {
      // Drag steers the heading; the intended great circle follows it.
      this.manualUntil = this.clock + IDLE_AUTOPILOT;
      this.steerAt = this.clock;
      turnBy = steer * TURN_RATE * dt;
      // t379u: a long drag takes over from "Walk there". The story's own walk is not cancelled (the
      // quest would set it again every tick, and each cancel used to queue another toast): the
      // player steers, and the story walk picks up again once they let go. A walk the player chose
      // on the Map ends, with one short note per drag.
      if (w.dest && !w.dest.stop && !w.dest.story && (this.steerHeld += dt) > 1.2) {
        const exploring = !!w.explore;
        this.clearDestination();
        if (!this.steerNoted) this.signals.toast({ title: 'Heading changed', detail: exploring ? 'Exploring stopped. Pick a spot on the Map to explore again.' : 'Walk there stopped. Pick a place on the Map to set off again.' });
        this.steerNoted = true;
      }
      this.path = [];
      this.endDetour();
    } else if (!this.battle && !this.flight && !this.arrival?.shot) {   // (looking at a landmark: it stands and keeps its heading)
      this.seekPace = 1; this.seekSharp = false; this.seekTarget = null;
      const s = this.autopilot(this.clock >= this.manualUntil && !this.hold);
      // Close to a chest or foe the turn may be sharper (seek.ts), so the party never circles it.
      const lim = this.seekSharp ? TURN_BOOST : 1;
      turnBy = clamp(s, -lim, lim) * TURN_RATE * dt;
    }
    if (steer || this.battle) { this.seekPace = 1; this.seekSharp = false; }
    // Campfire rest (Todd 2026-12-12): while the camp scene shows, the party holds its heading. The
    // autopilot kept steering it at a standstill (toward the intended circle, a foe, a chest), and a
    // drag turned it too; the chase camera then swung round while the camp stayed fixed on screen.
    const campHold = !this.inside && this.campScene.shown;
    if (turnBy && !campHold) w.f = turn(w.p, w.f, turnBy);
    if (steer && !this.flight && !this.aboard && !campHold) { this.pole = norm(cross(w.p, w.f)); w.pole = this.pole; }
    // A drag that really turns the party is a steer: it holds that heading (a new steer replaces the old).
    if (steer && !this.flight && !this.aboard) {
      const was = this.dragTurn;
      this.dragTurn += Math.abs(turnBy);
      if (!campHold && this.dragTurn >= STEER_MIN_TURN) {
        if (was < STEER_MIN_TURN) this.decide('hold', `steered: hold the heading ${holdView(newHold(this.pole), w.p, this.planet.spawn).dir}${this.hold ? ' (replaces the last steer)' : ''}`);
        this.hold = newHold(this.pole);
      }
    } else this.dragTurn = 0;

    this.moving = false;
    if (this.flight) this.updateFlight(dt, steer);
    else if (this.aboard) { if (!this.battle && !this.opening && !this.vscene && this.clock >= this.pauseUntil) this.sail(dt, steer); }
    else if (!this.battle && !this.resting && !this.opening && !this.vscene && this.clock >= this.pauseUntil) {
      // Terrain and slope slow the walk (design §2.5.2): snow, marsh and fords are heavy going; climbing costs.
      const a0 = this.chart.altAt(w.p), a1 = this.chart.altAt(walk(w.p, w.f, 1).p);
      const rise = a0 >= 0 && a1 >= 0 ? clamp(a1 - a0, -SLOPE_MAX, SLOPE_MAX) : 0, grade = Math.max(0, rise);
      // [mountains-wide] Pace on the slope as the planners cost it (path.ts slopeCost): a climb is slow
      // going, so a route over a range is taken only when it is truly quicker than the way round.
      this.slopePace += (1 / slopeCost(rise) - this.slopePace) * Math.min(1, dt * 4);
      // Biomes set the pace too (rev 7, design §11.2): deserts, swamps, snow and highlands are slower going.
      // Climbing (a steep rise ahead): slower still, shorter steps, the party bunched up (drawWorld).
      this.climb += (clamp((grade - 0.35) / 1.4, 0, 1) - this.climb) * Math.min(1, dt * 3);
      const pcs = this.chart.toChart(w.p), steep = pcs ? this.g3.gradeAt(this.chart, pcs.x, pcs.y) : 0;
      this.steep += (clamp((steep - 0.5) / 2.5, 0, 1) - this.steep) * Math.min(1, dt * 2);
      // Water (water.ts): wading is slow going (WADE_SPEED); the canoe paddles and the ship sails.
      const wet = WATER[this.chart.tileAt(w.p)] === 1;
      // 2026-12-11: hauling the KO'd on the sled is slower going (vitals.ts dragSpeed).
      // [level-gap] On foot in lands the party has far outgrown, the walk speeds up (level-gap.ts).
      // Walking up to a chest, foe or traveller close by (seek.ts) is the normal pace: it turns and arrives as before.
      this.gapMul = easeSpeed(this.gapMul, this.boat || this.inside || this.inTown || this.seekTarget ? 1 : travelSpeedAt(g, this.placeLevel), dt);
      const step = SPEED * this.gapMul * dragSpeed(koCount(g)) * this.seekPace * dt * TILE_SPEED[this.chart.tileAt(w.p)] * waterSpeed(this.kindAt(w.p), wet, this.lakeBoat) * (PALETTE_SPEED[this.palette] ?? 1) * this.slopePace;
      // Face the way first (facing.ts): far off its body facing the party stops and turns in place, and
      // only walks on (walk cycle and all) once it roughly faces its way. The camera follows that body
      // loosely (loosecam.ts), so the party may walk across or toward the screen, shown side-on or face on.
      this.cameraUp();   // the body and camera turn even when no frame is drawn (draw calls it too)
      const gateOf = (f: V3) => walkGate(this.relToBody(w.p, f));
      const gate = gateOf(w.f);
      // The ship shadowing the party (free sailing) goes round landmarks and enemies too.
      if (this.shipAfloat) w.f = this.seaway.course(w.p, w.f, this.seaHazards(), this.dryAt, dt);
      let next = gate > 0 ? walk(w.p, w.f, step * gate) : { p: w.p, f: w.f };
      let went = step * gate;
      this.stallWalk += dt * gate * this.seekPace;   // turning in place (camera or seek.ts) is not pressing against something
      const stop = (q: V3) => this.chart.partyBlocked(q) || this.gated(q);
      if (stop(next.p) && !stop(w.p)) {
        if (this.gated(next.p)) this.noteGate(next.p);
        else if (!has(w.vehicles, 'airship') && inMoat(g.seed, next.p)) this.noteLava(next.p);
        // Slide along the obstacle: try small deflections, else turn in place.
        let moved = false;
        // A deflection far off screen-up turns the party to face it rather than sliding sideways.
        // [mountain-wide] Not against a hairpin's turn on the spot (mountain path): the two cancelled
        // out and the party stood there turning to and fro (seed 7, at the summit).
        const way = !campHold && this.pathHold && this.seekSharp && !this.seekTarget ? Math.sign(turnBy) : 0;
        for (const a of [0.4, -0.4, 0.8, -0.8, 1.3, -1.3]) {
          const f2 = turn(w.p, w.f, a), g2 = gateOf(f2);
          const n2 = walk(w.p, f2, step * g2);
          if (!stop(n2.p)) {
            // [talk-zoom] A deflection the body can barely walk (at the edge of the walk gate) is no slide: it
            // only shuffled the party a hair (and on seed 4242 a hair backwards); turn toward it instead.
            if (g2 > SLIDE_GATE) next = { p: n2.p, f: turn(n2.p, n2.f, -a * 0.85) };
            else { if (!way || Math.sign(a) === way) w.f = turn(w.p, w.f, a * 0.15); next = { p: w.p, f: w.f }; }
            went = step * g2;
            moved = true;
            break;
          }
        }
        if (!moved) { w.f = turn(w.p, w.f, TURN_RATE * dt); next = { p: w.p, f: w.f }; }
      }
      if (next.p !== w.p) {
        w.p = next.p; w.f = next.f;
        g.distance += went * 4;
        this.moving = true;
        if (!this.trail.length || angle(this.trail[0], w.p) * RADIUS > 0.45) { this.trail.unshift(w.p); this.trail.length = Math.min(this.trail.length, 8); }
      }
    }
    if (this.flight) this.deckScene(dt); else this.updateBoat(dt);
    this.recover(dt);
    if (this.clock >= this.nextReveal) {
      this.nextReveal = this.clock + 0.5;
      this.checkIsle();
      this.explorer.reveal(w.p, this.tileSource);
      addTrail(w, w.p);
      if (!this.battle && !this.travel && !this.opening) this.checkPlaces();   // a treasure reveal holds places (lairs, towns) too
    }
    this.ageFloats(dt);
    ageOpenChests(g, dt);   // an opened chest fades out and is gone shortly after its loot is taken

    if (this.battle) this.fight(dt);
    else if (!this.travel && !this.resting && !this.opening && !this.flight && !this.vscene) this.explore(dt);   // no random fights in the air (FF classic)
    // [fight-pace] The quiet after a fight is road to walk: resting, looting, flying and stops do not use it up.
    if (!this.battle && !this.enemy && (this.travel || this.resting || this.opening || this.flight || this.vscene || this.clock < this.pauseUntil)) this.nextEnemy += dt;
    if (!this.inside) this.updateRoad(dt);
    this.emitPlace();

    // Chests are where they belong (chestSites.ts, Todd 2026-12-13): beside landmarks, ruins, caves, lairs,
    // wrecks and the like, or now and then a stash by a cart, campfire, grave or fallen adventurer. Never
    // just out in the open any more.
    if (!this.treasure && !this.battle && !this.travel && !this.opening && !this.pathHold && this.clock >= this.nextChest) {
      this.nextChest = this.clock + 0.5;
      this.treasure = this.findSiteChest();
    }
    if (this.treasure) {
      const t = this.treasure;
      const l = this.local(t.p), d = Math.hypot(l.side, l.fwd);
      // seek.ts: within reach (or a stride off, roughly ahead), or close by for STUCK seconds.
      if (this.treasureNearOf !== t) { this.treasureNearOf = t; this.treasureNear = 0; }
      if (d < ARRIVE && !this.battle && !this.opening && !this.resting && !this.arrival) this.treasureNear += dt;
      if ((reached(l.side, l.fwd) || this.treasureNear >= STUCK) && !this.battle && !this.opening && !this.arrival) {
        this.treasure = null;
        this.nextChest = Math.max(this.nextChest, this.clock + SITE_BREATHER);   // a breather before the next one
        this.openChest(t.tier, t.p, t.site);
      } else if (d > (t.tapped ? 40 : this.siteSpot() + 6)) {
        this.leaveTreasure(20);
      }
    }
    // A newly spotted chest (any spawn path) bumps the cue, once per chest.
    if (this.treasure && this.treasure !== this.cueOf) { this.cueSeq++; this.cueLabel = this.treasure.site ? siteCue(this.treasure.site, this.treasure.site.kind === 'stash' || nameKnown(this.game, this.treasure.site.poi)) : this.boat ? 'Floating crate nearby' : 'Treasure nearby'; }
    this.cueOf = this.treasure;
  }

  /**
   * Out of battle (2026-12-11, Todd: "Final Fantasy rules"): no HP comes back by walking. Healers Cure
   * the wounded and Raise the fallen with MP (which trickles back), potions and feathers are used when
   * nothing better is coming (vitals.ts fieldCare); the KO'd ride the sled until revived. A party worn
   * below REST_AT still stops to make camp (campRest: the standing heroes heal, the KO'd do not; GB-137
   * draws it up close); a party that cannot heal itself walks to a church, inn, castle camp or spring
   * (checkHealGoal).
   */
  private recover(dt: number) {
    const g = this.game;
    if (this.battle) return;
    // No campfire aloft or afloat (Todd 2026-12-11): a rest due in the airship or on the canoe / ship
    // waits for land (needsRest still holds there), and one under way when the party boards stops.
    if (this.flight || this.boat) this.resting = false;
    else if (!this.resting && needsRest(g) && !this.inside && !this.arrival) this.resting = true;
    if (this.resting) { if (campRest(g, dt)) this.resting = false; }   // at the fire nobody casts or drinks
    else for (const e of fieldCare(g, dt, this.careClock)) this.careEvent(e);
    this.jobs.load(g);   // the next fight starts from each hero's own HP
    if (this.afterWipe && !this.resting && !koCount(g)) this.afterWipe = false;
    if (this.clock >= this.nextHealCheck) { this.nextHealCheck = this.clock + 1; this.checkHealGoal(); }
  }
  private readonly careClock = newCareClock();
  private nextHealCheck = 0;
  private healNear = 0;
  /** Healing spots that did not help when reached (id -> clock), skipped for 10 minutes. */
  private readonly healTried = new Map<string, number>();
  /** Where the party is walking to heal (a church town, inn, castle camp or spring), or null. */
  private healGoal: { id: string; name: string; p: V3; kind: string } | null = null;
  get healingAt() { return this.healGoal?.name ?? null; }

  /** A Cure, Raise, potion or feather between fights: a float over the party; words only for a revival. */
  private careEvent(e: CareEvent) {
    const name = heroNames[e.target] ?? 'A hero', by = heroNames[e.by] ?? 'A hero';
    switch (e.kind) {
      case 'cure': case 'cureAll':
        if (e.kind === 'cure' || e.target === 0) this.heroFloats.push({ text: e.kind === 'cure' ? `Cure ${name}` : 'Cura', color: '#9ff0c8', age: 0, x: 0, y: -6 });
        this.signals.sound('heal');
        break;
      case 'potion':
        this.heroFloats.push({ text: `${name}: Potion`, color: '#9ff0c8', age: 0, x: 0, y: -6 });
        this.signals.sound('heal');
        break;
      case 'raise':
        this.signals.sound('heal');
        this.signals.toast({ title: `${by} raised ${name}!`, detail: 'Back on their feet, a little shaky.', tone: 'level' });
        break;
      case 'feather':
        this.signals.sound('heal');
        this.signals.toast({ title: `${name} is revived!`, detail: `A Phoenix Feather (${bagOf(this.game).feathers} left).`, tone: 'level' });
        break;
    }
  }

  /**
   * The party cannot heal itself (a hero KO'd and nobody can Raise, or the living low with no MP or
   * potions): head for the nearest healing spot it knows (vitals.ts needsCare), and stop picking
   * fights on the way. Clears itself once healed.
   */
  private checkHealGoal() {
    const g = this.game, w = g.world!;
    const need = needsCare(g);
    if (!need) { if (this.healGoal) this.decide('heal', `no care needed any more: trip to ${this.healGoal.name} over`); this.healGoal = null; return; }
    const hg = this.healGoal;
    if (hg && !this.inside && !this.battle) {
      // Arrived but it did not help (a shrine still refilling, a door that would not open): try the next one.
      if (angle(hg.p, this.pos) * RADIUS < 4 && ++this.healNear > 6) { this.decide('heal', `${hg.name} did not help: try the next healer`); this.healTried.set(hg.id, this.clock); this.healGoal = null; this.healNear = 0; }
      else if (angle(hg.p, this.pos) * RADIUS >= 4) this.healNear = 0;
    }
    if (this.healGoal || this.inside || this.battle || this.travel || this.defeat || this.flight) return;
    const spot = this.nearestHealing(need === 'ko');
    if (!spot) return;
    this.healGoal = spot;
    this.decide('heal', `need ${need}: head to ${spot.name} (${spot.kind}) ${(angle(spot.p, this.pos) * RADIUS).toFixed(0)} tiles, fights avoided on the way`);
    this.campDetour = null;
    this.path = [];
    const who = livingOf(g).length === 1 ? `${heroNames[livingOf(g)[0]]} hauls the others` : 'The party heads';
    this.signals.toast({ title: need === 'ko' ? `${who} to ${spot.name}` : `Off to ${spot.name} to heal`, detail: spot.kind === 'spring' ? 'A spring that revives and heals.' : spot.kind === 'camp' ? 'A castle camp: rest and recover.' : 'Its church raises the fallen.', tone: 'region' });
    void w;
  }

  /** The nearest known place that heals (revives, for `revive`): towns and castles, camps, springs. */
  private nearestHealing(revive: boolean) {
    const g = this.game, w = g.world!, p = this.pos, now = Date.now();
    let best: { id: string; name: string; p: V3; kind: string } | null = null, bd = Infinity;
    const offer = (id: string, name: string, q: V3, kind: string) => {
      if (this.clock - (this.healTried.get(id) ?? -1e9) < 600) return;
      const d = angle(p, q); if (d < bd) { bd = d; best = { id, name, p: q, kind }; }
    };
    for (const e of w.journal ?? []) {
      if (!Array.isArray(e.p)) continue;
      if (e.kind === 'town' || e.kind === 'port' || (e.kind === 'castle' && !castleOf(g.seed, e.region)?.ruined)) offer(e.id, e.name, e.p, e.kind);
      else if (e.kind === 'spring' && !springDry(w, e.id, now, SPRING_COOLDOWN)) offer(e.id, e.name, e.p, 'spring');
      else if (e.kind === 'shrine' && !revive) offer(e.id, e.name, e.p, 'shrine');
    }
    for (const id of w.camps ?? []) { const c = campById(g.seed, id); if (c) offer(c.id, c.name, c.p, 'camp'); }
    return best as { id: string; name: string; p: V3; kind: string } | null;
  }

  /** Healing at a town (2026-12-11): the church raises the fallen for a fee, the inn heals the living; the shop restocks potions. */
  private townCare(name: string): boolean {
    const g = this.game, kos = koCount(g);
    if (kos) {
      const r = church(g);
      this.signals.sound('heal');
      const who = r.revived.map(i => heroNames[i]).join(', ');
      this.signals.toast({ title: r.revived.length === 1 ? `${who} was revived at ${name}!` : `Revived at ${name}'s church`, detail: `${r.revived.length > 1 ? `${who}. ` : ''}The priest took ${format(r.paid)} gold${r.paid < r.fee ? ' (all you had)' : ''}.`, tone: 'level' });
    } else if (livingOf(g).some(i => vitalsOf(g).hp[i] < 1)) {
      restoreParty(g, { revive: false });
      this.heroFloats.push({ text: 'HP full', color: '#9ff0c8', age: 0, x: 0, y: 0 });
    } else restoreParty(g, { revive: false });
    const b = restock(g);
    if (b.potions || b.feathers) this.rewardFloats.push({ text: `+${b.potions ? `${b.potions} Potion${b.potions > 1 ? 's' : ''}` : ''}${b.potions && b.feathers ? ', ' : ''}${b.feathers ? 'Phoenix Feather' : ''}`, color: '#9ff0c8', age: 0, x: 0, y: 0 });
    this.healGoal = null;
    this.jobs.load(g);
    return kos > 0;
  }

  /** HP reached 0: the heroes fall, then regroup at a camp (design §4.5). */
  private wipe() {
    tele.wipe(this, this.battle);   // [analytics]
    const s = this.inside;
    if (s) {
      // Beaten inside: regroup outside like anywhere else; floor progress and chests are kept.
      this.inside = null;
      const w = this.game.world!;
      w.inside = undefined;
      w.p = s.entry.p; w.f = s.entry.f;
      this.explorer.mark(s.poi.id, Date.now());
    }
    // The foe and any chest stay where they are while the heroes fall: jump() clears them at the
    // respawn, under the dissolve, so nothing vanishes on screen.
    this.battle = null;
    this.resting = false; this.path = [];
    this.jobs.end(this.game); // [jobs] everyone is down (vitals.ts)
    { const v = vitalsOf(this.game); v.ko.fill(true); v.hp.fill(0); syncPool(this.game); }   // hp 0
    this.heroFloats = [];
    this.healGoal = null;
    this.campDetour = null;
    this.defeat = { t: 0, respawned: false, name: '', level: this.game.level };
    this.hold = null;
    this.signals.music('overworld');
  }

  private updateDefeat(dt: number) {
    const d = this.defeat!, g = this.game, w = g.world!;
    d.t += dt;
    if (!d.respawned && d.t >= FALL + DIM) {
      const power = partyPower(g), fellAt = d.level ?? g.level;
      // The nearest camp, or one in easier lands when it fell out of its depth or keeps falling (respawnPoint).
      const camp = respawnPoint(g.seed, w, power, this.pos, fellAt);
      unlockCamp(g.seed, w, camp.id);
      // A wall (the foes outclassed the party): a short retreat banner. Nothing is lost.
      const wall = powerRatio(power, fellAt) < WALL_RATIO;
      recordWipe(w, power, Date.now());
      this.snapshot();
      this.jump(camp.p, camp.f);   // facing where it fell
      w.camp = camp.p; w.lastCamp = camp.id;
      // 2026-12-11 (FF rules): the castle's people raise everyone, weak (WIPE_HP); a tenth of the carried gold
      // is lost. Wake at the camp's fire and rest there (GB-137's campfire scene) before walking on.
      const lost = wipePenalty(g);
      this.jobs.load(g);
      this.resting = true;
      this.afterWipe = true;
      this.explorer.mark(camp.id, Date.now());
      // A Walk there into lands far beyond the party would only lead it back to the same death: drop it.
      const dest = w.dest;
      if (dest && !dest.story && Array.isArray(dest.p) && danger(g.seed, dest.p, this.planet.spawn) > dangerLimit(power, false)) { if (dest.stop) w.dest = dest.stop.onward; else dropDest(w, dest); }   // (a stop on a flight, a side trip: the trip goes on)
      d.respawned = true; d.name = camp.name;
      tele.revive('camp');   // [analytics]
      const where = `${camp.name} (Lv ${camp.shown} camp)`;
      const farm = farming(w, power);
      this.farmShown = farm;
      const cost = lost ? `Lost ${format(lost)} gold.` : 'Nothing lost.';
      this.signals.toast(farm
        ? { title: `The party wakes up at ${camp.name}`, detail: `Beaten again (${where}). ${cost} It trains nearby until you level heroes or upgrade gear.`, tone: 'boss', tap: true }
        : wall
          ? { title: `The party wakes up at ${camp.name}`, detail: `Too strong there (Lv ${displayLevel(fellAt)}). ${cost} Grind a little, then push again.`, tone: 'boss', tap: true }
          : { title: `The party wakes up at ${camp.name}`, detail: `${where}. ${cost} Grind a little to grow stronger.`, tone: 'boss', tap: true });
      this.signals.save();
    }
    if (d.t >= FALL + DIM + RISE) this.defeat = null;
  }

  /**
   * The KO sled on the overworld (sled.ts): behind the rearmost one or two haulers (the party walks up
   * the screen, so behind is nearer the camera), roped to their hands.
   */
  private drawSledBehind(at: (s: { d: number; x: number; y: number } | null, k: number, render: () => void, bias?: number, free?: boolean, cast?: (c: CanvasRenderingContext2D) => void, party?: boolean, rig?: Rig) => void,
    haul: { x: number; y: number; d: number; k: number }[], riders: number[], anchor: { x: number; y: number; d: number } | null = null) {
    const ctx = this.ctx, g = this.game, rear = haul.slice().sort((a, c) => c.y - a.y).slice(0, 2), down = { x: 0, y: 1 };
    const k0 = rear[0].k, x0 = anchor ? anchor.x : rear.reduce((t, h) => t + h.x, 0) / rear.length, y0 = anchor ? anchor.y : rear[0].y + SLED_GAP * k0;
    // Framing (Todd 2026-12-11): the sled trails below the party, toward the tab bar. Lift the view up to
    // the bar's height so it clears it (drawWorld blits the frame up), then fit what is left (fitSled).
    const reach = sledScreenBox(x0, y0, k0, riders.length, down).y1 - (H - this.chrome.bottom - SLED_MARGIN);
    this.liftGoal = clamp(reach, 0, this.chrome.bottom);
    const f = fitSled(x0, y0, k0, riders.length, down, this.viewBand(), (SLED_GAP - 4) * k0);
    const k = f.k, x = f.x, y = f.y, L = Math.round(this.lift), sb = sledScreenBox(x, y, k, riders.length, down);
    this.sledShown = { x0: sb.x0, y0: sb.y0 - L, x1: sb.x1, y1: sb.y1 - L, k };
    at({ d: anchor ? anchor.d - 0.2 : rear[0].d - 0.35, x, y }, k, () => {
      for (const h of rear) drawRope(ctx, (h.x - x) / k + 3, (h.y - y) / k - 12, 0, 1, this.clock);
      drawSled(ctx, g, riders, this.clock, this.moving, down);
    }, 0, true);
  }

  /**
   * What the HUD (top) and the tab bar (bottom) cover of the canvas, in canvas px (main.ts measures
   * them; zero headless). The sled is kept in the band between them.
   */
  private chrome = { top: 0, bottom: 0 };
  /** Where the sled showed on screen last frame (canvas px, after the lift; tests and tools). */
  sledShown: { x0: number; y0: number; x1: number; y1: number; k: number } | null = null;
  setChrome(top: number, bottom: number) {
    this.chrome = { top: clamp(top, 0, H / 3), bottom: clamp(bottom, 0, H / 3) };
  }
  /** The overworld view is drawn this many rows higher (a sled near the tab bar), eased; taps follow it. */
  private lift = 0;
  private liftGoal = 0;
  get lift_() { return this.lift; }
  /** The uncovered band of the canvas in this frame's drawing coordinates (before the lift blit). */
  viewBand(): Band {
    const L = this.inside ? 0 : Math.round(this.lift);
    return { top: this.chrome.top + L, bottom: H - this.chrome.bottom + L, left: 0, right: W };
  }
  /** Move the finished frame up by the lift; the rows it leaves (under the tab bar) take the bar's ink. */
  private liftFrame(dt: number) {
    this.lift += clamp(this.liftGoal - this.lift, -40 * dt, 40 * dt);
    if (Math.abs(this.liftGoal - this.lift) < 0.05) this.lift = this.liftGoal;
    this.liftGoal = 0;   // set again by the next frame's sled
    const L = Math.round(this.lift), ctx = this.ctx, c = ctx.canvas as HTMLCanvasElement | undefined;
    if (L <= 0 || !c || !c.width) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(c, 0, L * BASE, W * BASE, (H - L) * BASE, 0, 0, W * BASE, (H - L) * BASE);
    ctx.fillStyle = '#0c0e24';
    ctx.fillRect(0, (H - L) * BASE, W * BASE, L * BASE);
    ctx.restore();
  }

  /** Inside (towns, dungeons): the sled trails the last hauler along the way it walks (tile coords, top-down). */
  private sledTrail: { x: number; y: number; dx: number; dy: number } | null = null;
  private drawSquadSled(sq: Squad, riders: number[], haulers: number[], objs: { y: number; draw: () => void }[], Z: number) {
    const ctx = this.ctx, g = this.game, v = this.inside!.view;
    const h = sq.w[haulers[haulers.length - 1]];
    if (!h) return;
    const t = this.sledTrail ??= { x: h.x, y: h.y, dx: 0, dy: 1 };
    const mx = h.x - t.x, my = h.y - t.y, ml = Math.hypot(mx, my);
    if (ml > 0.02) { t.dx += (mx / ml - t.dx) * 0.2; t.dy += (my / ml - t.dy) * 0.2; }
    if (ml > 3) { t.dx = 0; t.dy = 1; }   // a jump (stairs, a new floor): start straight behind
    t.x = h.x; t.y = h.y;
    const dl = Math.hypot(t.dx, t.dy) || 1, bx = -t.dx / dl, by = -t.dy / dl;   // back along the way it walks
    const sx = h.x + bx * 0.55, sy = h.y + by * 0.55;
    const unZ = (m: { x: number; y: number }) => ({ x: ((m.x - v.px) / v.zk + v.px) / Z, y: ((m.y - v.py) / v.zk + v.py) / Z });
    // Framing (2026-12-11): on screen the sled is drawn at 1 canvas px per sled px; keep it inside the
    // room's view (between the HUD / top edge and the bottom bar), sliding it in toward the hauler first.
    const m = this.inScreen(sx, sy), mh = this.inScreen(h.x, h.y), vb = this.viewBand();
    const band = { top: Math.max(vb.top, IN_VIEW_TOP * Z), bottom: Math.min(vb.bottom, IN_VIEW_BOTTOM * Z), left: vb.left, right: vb.right };
    const f = fitSled(m.x, m.y, 1, riders.length, { x: bx, y: by }, band, Math.hypot(m.x - mh.x, m.y - mh.y) * 0.6);
    const at = unZ(f), hand = unZ(mh), scale = f.k / (Z * v.zk);
    this.sledShown = { ...sledScreenBox(f.x, f.y, f.k, riders.length, { x: bx, y: by }), k: f.k };
    objs.push({ y: sy - 0.001, draw: () => {
      ctx.save();
      ctx.translate(Math.round(at.x * Z) / Z, Math.round(at.y * Z) / Z);
      ctx.scale(scale, scale);
      drawRope(ctx, (hand.x - at.x) / scale, (hand.y - at.y) / scale - 12, 0, 0, this.clock);
      drawSled(ctx, g, riders, this.clock, h.moving, { x: bx, y: by });
      ctx.restore();
    } });
  }

  /** The party is still weak after a wipe (a Rally heals it at once). */
  private afterWipe = false;
  /**
   * Rally (Purple Gems, t378u): 'revive' while the heroes are falling (they get up where they are,
   * at full HP, and are not sent back to camp); 'heal' while they are still weak after a wipe, or a
   * hero lies KO'd on the sled between fights.
   */
  get rallyKind(): 'revive' | 'heal' | null {
    if (this.defeat && !this.defeat.respawned) return 'revive';
    // 2026-12-11: a wiped party wakes weak at its camp's fire; Rally gets it up at once, and on the
    // road it raises the KO'd off the sled.
    if (!this.battle && !this.defeat && (koCount(this.game) > 0 || this.afterWipe)) return 'heal';
    return null;
  }
  /** Do the Rally (the caller has charged the gems). False when there is nothing to rally from. */
  rally() {
    const k = this.rallyKind;
    if (!k) return false;
    if (k === 'revive') this.defeat = null;
    tele.revive('rally_gems', k === 'revive' ? 'wiped' : 'weak_after_wipe');   // [analytics]
    restoreParty(this.game, { revive: true });
    this.jobs.load(this.game);
    this.healGoal = null;
    this.resting = false;
    this.afterWipe = false;
    this.signals.sound('heal');
    return true;
  }

  /** Farm mode after repeated wipes: the HUD shows an upgrade nudge until power rises. */
  get needsUpgrades() { return farming(this.game.world!, this.power); }

  get resting_() { return this.resting; }
  /** GB-137: the campfire scene (tests, the HUD). */
  get camp_() { return this.campScene; }

  /** Smooth the palette weights toward what is under, around and ahead of the party (≈2 s time constant). */
  private updateAmbient(dt: number) {
    const target = new Float32Array(BIOMES.length);
    const probes = [this.pos, this.ahead(20), this.ahead(10, 12), this.ahead(10, -12), this.ahead(-10, 12), this.ahead(-10, -12)];
    for (const q of probes) {
      const bl = this.chart.blendAt(q);
      const w = 1 / probes.length;
      if (bl) { target[bl.a] += w * (1 - bl.t); target[bl.b] += w * bl.t; } else target[this.palette] += w;
    }
    const k = this.ambSnap ? 1 : Math.min(1, dt / 2);
    this.ambSnap = false;
    for (let i = 0; i < target.length; i++) this.amb[i] += (target[i] - this.amb[i]) * k;
    // Held music biome with the director's dead band: hand over at 0.6, back below 0.4.
    let top = 0;
    this.amb.forEach((w, i) => { if (w > this.amb[top]) top = i; });
    if (this.musicBiome < 0 || this.amb[this.musicBiome] < 0.02) this.musicBiome = top;
    let other = -1;
    this.amb.forEach((w, i) => { if (i !== this.musicBiome && (other < 0 || w > this.amb[other])) other = i; });
    const held = this.amb[this.musicBiome], oth = other >= 0 ? this.amb[other] : 0;
    let mix = held + oth > 0 ? oth / (held + oth) : 0;
    if (mix >= 0.6) { const t = this.musicBiome; this.musicBiome = other; other = t; mix = 1 - mix; }
    this.musicOther = other >= 0 && oth > 0.004 ? other : this.musicBiome;
    this.musicMix = this.musicOther === this.musicBiome ? 0 : mix;
  }

  /** The two strongest ambient palettes and the mix toward the second. */
  get ambient() {
    let a = this.palette, wa = -1, b = this.palette, wb = -1;
    this.amb.forEach((w, i) => { if (w > wa) { b = a; wb = wa; a = i; wa = w; } else if (w > wb) { b = i; wb = w; } });
    if (wb <= 0.004) return { a, b: a, k: 0 };
    return { a, b, k: wb / (wa + wb) };
  }

  /** Continuous place context for the music layer (design §2.8). */
  get ambience(): Ambience {
    const bl = this.blend, reg = this.planet.regions;
    const other = bl.a === this.region ? bl.b : bl.a;
    const mix = bl.a === this.region ? bl.t : 1 - bl.t;
    const b = this.battle;
    return {
      region: this.region, neighbor: other, biome: this.musicBiome < 0 ? this.palette : this.musicBiome, neighborBiome: this.musicBiome < 0 ? this.palette : this.musicOther,
      mix: Math.round(this.musicMix * 1000) / 1000, regionMix: Math.round(mix * 1000) / 1000, danger: this.placeLevel, level: displayLevel(this.placeLevel), island: this.island, power: this.power, atSea: this.boat && !this.inside, inTown: (this.inTown && !this.flight) || this.inside?.plan.kind === 'town',
      port: this.inside ? this.inside.plan.theme === 'port' : this.inPort, inDungeon: this.inside?.plan.kind === 'dungeon', dread: this.inDread,
      inBattle: !!b, battleKind: !b ? 'none' : b.foe.guardian ? 'guardian' : b.foe.interior ? 'dungeon' : 'normal', boss: !!b?.foe.boss,
      flying: !!this.flight && !this.inside,
      night: Math.round(this.light.night * 100) / 100,
      foeSize: b?.foe.look.size ?? 0,
      inCastle: this.inside?.plan.kind === 'castle',
      interior: this.inside ? { theme: this.inside.plan.theme, floor: this.inside.floor, depth: this.inside.plan.floors, boss: this.inside.atBoss || b?.foe.interior === 'boss', site: this.inside.plan.kind === 'site' } : null,
    };
  }

  private emitPlace() {
    if (!this.signals.place) return;
    const a = this.ambience;
    const key = `${a.region}|${a.biome}|${a.atSea}|${a.inTown}|${a.inDungeon}|${a.dread}|${a.battleKind}|${a.inCastle}|${a.interior?.theme}|${a.interior?.floor}|${a.interior?.boss}`;
    if (key === this.placeKey) return;
    this.placeKey = key;
    this.signals.place(a);
  }

  private updateTravel(dt: number) {
    const tr = this.travel;
    if (!tr) return;
    tr.t += dt;
    if (tr.phase === 'out' && tr.t >= TRAVEL_OUT && tr.gem) {
      // Gem travel: land at the planned spot facing the place; the walk there does the arriving.
      const land = tr.gem.land, far = angle(land, tr.p) * RADIUS;
      this.snapshot();
      this.jump(land, far > 0.5 ? bearingTo(land, tr.p) : this.heading);
      const d = this.game.world!.dest;
      if (d?.id === tr.id) {
        const p = this.pos, f = tangent(p, [d.p[0] - p[0], d.p[1] - p[1], d.p[2] - p[2]]);
        this.pole = norm(cross(p, f)); this.game.world!.pole = this.pole;
      }
      this.signals.toast({ title: `Arrived near ${tr.name}`, detail: far > 30 ? `The last ${Math.round(far).toLocaleString('en-US')} paces are walked: the party heads in on foot.` : 'The party walks the last few steps in.', tone: 'region' });
      tr.phase = 'in'; tr.t = 0;
    } else if (tr.phase === 'out' && tr.t >= TRAVEL_OUT) {
      // Arrive 6 tiles before the town, facing it, already walking in.
      const back = walk(tr.p, this.heading, -6).p;
      this.snapshot();
      this.jump(back, bearingTo(back, tr.p));
      this.manualUntil = this.clock + 4;
      this.namedPlace = tr.id;
      this.signals.toast(isCampId(tr.id)
        ? { title: `Arrived at ${tr.name}`, detail: 'A safe camp: the party rests here to full strength.', tone: 'region' }
        : { title: `Arrived at ${tr.name}`, detail: 'Fast travel between discovered towns is free.', tone: 'region' });
      this.arrived.set(tr.id, this.clock);
      // [quest interiors] A step that fast travel lands on completes the old way (no interior).
      this.fastGateUntil = this.clock + 30;
      if (!tr.id.startsWith('castle:') && !isCampId(tr.id)) this.events.emit(tr.port ? 'port_arrived' : 'town_arrived', { id: tr.id, name: tr.name, regionId: tr.region, first: false, fastTravel: true });
      tr.phase = 'in'; tr.t = 0;
    } else if (tr.phase === 'in' && tr.t >= TRAVEL_IN) this.travel = null;
  }

  /** Point on the intended great circle `ahead` tiles beyond the party's projection onto it. */
  private intendedPoint(ahead: number): V3 {
    const p = this.pos, n = this.pole;
    const pc = norm([p[0] - n[0] * dot(p, n), p[1] - n[1] * dot(p, n), p[2] - n[2] * dot(p, n)]);
    return walk(pc, norm(cross(n, pc)), ahead).p;
  }

  /** A camp not yet reached that the party is walking over to (a short detour), or null. */
  private campDetour: Camp | null = null;
  /**
   * Castle camps: a camp within CAMP_DETOUR tiles that is not a checkpoint yet (and not too dangerous)
   * is worth a short detour: the autopilot walks over to it, then carries on (the destination is kept).
   */
  private checkCampDetour() {
    const g = this.game, w = g.world!, d = this.campDetour;
    if (d && (campUnlocked(w, d.id) || angle(d.p, this.pos) * RADIUS > CAMP_DETOUR * 1.5)) this.campDetour = null;
    if (this.campDetour || this.healGoal || this.inside || this.battle || this.travel || this.defeat || w.dest?.hold || this.hold) return;
    const limit = dangerLimit(this.power, farming(w, this.power));
    let best: Camp | null = null;
    for (const c of campsBeside(g.seed, this.pos)) {
      if (campUnlocked(w, c.id) || c.danger > limit) continue;
      if (!best || angle(c.p, this.pos) < angle(best.p, this.pos)) best = c;
    }
    if (!best) return;
    this.campDetour = best;
    this.decide('camp', `detour to camp ${best.name}`);
    this.path = [];
    this.signals.toast({ title: `A camp nearby: ${best.name}`, detail: `Lv ${best.shown} camp. The party makes a short detour to make it a checkpoint.`, tone: 'region' });
  }

  /** Bend the intended circle away from zones well above party power (design §3, §4). */
  private avoidDanger(force = false) {
    const seed = this.game.seed, spawn = this.planet.spawn;
    const p = this.pos;
    const fi = norm(cross(this.pole, p));
    const at = (a: number) => {
      const f = turn(p, fi, a);
      return { a, d: danger(seed, walk(p, f, 40).p, spawn), f };
    };
    const w = this.game.world!;
    const farm = farming(w, this.power);
    if (farm && w.camp && angle(p, w.camp) * RADIUS > FARM_RADIUS) {
      // Farm mode: stay near the camp, where the fights are winnable.
      this.pole = norm(cross(p, bearingTo(p, w.camp)));
      w.pole = this.pole;
      this.path = [];
      return;
    }
    const ahead = at(0);
    if (!force && ahead.d <= dangerLimit(this.power, farm)) return;
    const options = [0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI].map(at);
    const best = options.reduce((m, o) => o.d < m.d ? o : m, options[0]);
    if (!force && best.d >= ahead.d) return;
    this.decide('danger', `turn aside ${best.a.toFixed(1)} rad: ahead Lv ${ahead.d.toFixed(1)} too dangerous${force ? ' (forced)' : ''}`);
    this.pole = norm(cross(p, best.f));
    this.game.world!.pole = this.pole;
    this.path = [];
    const reg = regionAt(seed, walk(p, fi, 40).p);
    if (reg !== this.warnedRegion) {
      this.warnedRegion = reg;
      this.signals.toast({ title: 'Turning aside', detail: `${this.planet.regions[reg].name} looks too dangerous (Lv ${displayLevel(ahead.d)}).`, tone: 'boss' });
    }
  }

  /**
   * Turn request in [-1, 1]. Always: steer around mountains and cliffs (A* on the chart when the
   * straight line is blocked). When idle: short detours to foes, chests and places, and bend the
   * intended heading away from zones that are too dangerous.
   */
  /** Re-aim at the "Walk there" destination each second (idle only), and notice arrival. */
  private steerToDest(idle: boolean) {
    const w = this.game.world!, d = w.dest;
    if (d?.stop && d.stop.walk === undefined) return;  // wander until the stop timer calls the party back
    if (!d || !Array.isArray(d.p)) { this.nearGoal = null; return; }
    const p = this.pos, left = angle(p, d.p) * RADIUS;
    // Off to a healer or a camp first. But the last stretch is walked all the same (autopilot), so arriving
    // counts there: a party with a hero on the sled walked round a landmark for good (Todd 2026-12-27).
    const aside = !!this.campDetour || !!this.healGoal;
    if (aside && left >= LAST_STRETCH) { this.nearGoal = null; return; }
    // Arrived (Todd 2026-12-13): at the place, or as close as the ground lets the party get (no closer
    // for NEAR_STALL s within NEAR_GOAL tiles: a ledge, the last of a range). Never a loop at the door.
    // A 3D landmark is reached at its foot (as checkPlaces finds it), not after pacing round it for its middle.
    const lm = this.chart.pois.find(q => q.id === d.id && q.kind === 'landmark'), near = 5 + (lm ? this.footOf(lm) : 0);
    const stalled = left >= near && this.nearStalled(d.id, left);
    if (stalled) this.decide('dest', `no closer to ${d.name} for ${left <= NEAR_GOAL ? NEAR_STALL : FAR_STALL} s at ${left.toFixed(1)} tiles: arrived`);
    const there = left < near || stalled;
    // Sent here before its name was known (known-names.ts): arriving, or word of it on the way, gives it.
    if (isUnknownName(d.name) && (there || nameKnown(this.game, d.id))) d.name = this.poiById(d.id)?.name ?? d.name;
    // A held stop at a dungeon (main story's boss step) just left unbeaten, or already cleared: the
    // party trains round about (no steering at the door, no banner) until it can go back in.
    if (this.destParked(d, left)) { this.nearGoal = null; return; }
    // An armory stop (main story, quests/engine.ts armorySteps): at the town, walk in; the armory is
    // visited first (town-gen plan.armory) and that completes the quest step.
    if (d.armory && there) {
      if (d.armory > armoryState(this.game).visited && !this.inside && !this.battle && !this.travel && !this.defeat) {
        const q = placeById(this.game.seed, d.id);
        this.firstVisit(d.id);
        if (q && !this.inside) this.enterInterior({ id: q.id, kind: q.kind as PoiKind, name: q.name, region: q.region, p: q.p });
      }
      return;
    }
    // A maker's town (main story): the talk and the reveal play here (vehicle-quests.ts).
    if (d.vehicle && there) { this.startVehicleScene(d.vehicle, d.name); return; }
    // The airship (airship.ts, Final Fantasy rules): walk to where it is parked, board, fly, set down
    // on clear ground near the destination and walk in. Only when that beats walking all the way.
    const ship = this.flight || d.stop || aside ? null : this.parkedShip();   // (a stop's place is walked to from where it landed)
    if (ship) {
      const trip = this.tripTo(d, ship);
      if (trip.fly && trip.land) {
        if (angle(p, ship) * RADIUS <= AT_SHIP) {
          if (this.clock >= this.nextFlyCheck && this.canBoard()) { this.nextFlyCheck = this.clock + 1; this.takeOff(d.p, d.name, trip.land, trip.route ?? [trip.land]); }
          else this.bias = ship;
          return;
        }
        // On the way back to the airship: steer for it.
        if (angle(p, ship) * RADIUS < 40) this.bias = ship;
        if (idle) {
          const want = norm(cross(p, bearingTo(p, ship)));
          if (dot(want, this.pole) < 0.9995) { this.pole = norm([0, 1, 2].map(i => this.pole[i] * 0.8 + want[i] * 0.2) as V3); w.pole = this.pole; }
        }
        return;
      }
    }
    // [ports] Across the water (ports.ts): walk to where the ship is docked, board, sail to the harbour by
    // the destination and walk in from there.
    const sea = this.flight || d.stop || aside ? null : this.seaTrip(d);
    if (sea) {
      const at = harbourAt(this.game.seed, sea.board).p, toShip = angle(p, at) * RADIUS;
      if (toShip <= AT_DOCK * 2 || this.dockStalled(sea.board.id, toShip)) {
        if (this.canBoard()) this.setSail(d, sea); else this.bias = at;
        return;
      }
      if (toShip < 40) this.bias = at;
      if (idle) {
        const want = norm(cross(p, bearingTo(p, at)));
        if (dot(want, this.pole) < 0.9995) { this.pole = norm([0, 1, 2].map(i => this.pole[i] * 0.8 + want[i] * 0.2) as V3); w.pole = this.pole; }
      }
      return;
    }
    if (!d.stop && !aside) this.acrossOnFoot(d, left, idle);
    // A boss door (the story's dungeon step): walk straight in; the dungeon takes it from here.
    if (d.hold && there) { this.enterDest(d.id); return; }
    // Explore This Area, the trip there: arriving starts the roaming (the next waypoint, inside the area).
    if (d.id === EXPLORE_GO && w.explore && there) { this.decide('dest', `reached ${d.name}: exploring`); this.exploreNext(); return; }
    if (d.id.startsWith('explore')) {
      // Explore mode: at a waypoint, on to the next (or rest); resting, stay put at the area's heart.
      if (d.id === 'explore:rest') { if (there) return; }
      else if (there) { this.exploreNext(); return; }
    }
    // [quest interiors] A quest step's place: walk up to the door and in (questDoor), then on.
    if (there && this.questCallsAt(d.id).length && this.questGate(d.id)) {
      if (stalled) { this.firstVisit(d.id); const q = this.poiById(d.id); if (q && (this.inside || this.enterInterior(q))) return; }
      this.bias = d.p; return;
    }
    if (there) {
      // A chained walk (the main story) carries straight on to the next place.
      const next = d.then?.[0], on = next?.name ?? queued(d)[0];
      this.decide('dest', `arrived at ${d.name}${on ? `, on to ${on}` : ''}`);
      this.arrivedAt = { id: d.id, until: this.clock + DEST_GRACE };
      this.advanceDest(d);
      // Sent to a dungeon or castle from the Map: in at once (Todd 2026-12-28: "they just tag it and keep walking").
      if (!d.stop && !next && this.enterDest(d.id)) return;
      this.signals.toast({ title: `Arrived at ${d.name}`, detail: d.stop ? 'The party explores here for 45 seconds, then flies on.' : next ? `On toward ${next.name}.` : on ? `Back on the way: ${on}.` : 'The party will carry on exploring from here.', tone: 'region' });
      // A place to go into (a dungeon at the end of a Walk there): in now, wherever the ground stopped the party.
      if (stalled) this.enterDest(d.id);
      return;
    }
    if (left < 40) this.bias = d.p;   // the last stretch: walk right up to it
    if (!idle) return;
    const want = norm(cross(p, bearingTo(p, d.p)));
    if (dot(want, this.pole) < 0.9995) {
      this.pole = norm([0, 1, 2].map(i => this.pole[i] * 0.8 + want[i] * 0.2) as V3);
      w.pole = this.pole;
    }
  }

  /** The destination is reached: the chained walk's next place, or none; a stop's place: its time there starts. */
  private advanceDest(d: NonNullable<WorldSave['dest']>) {
    const w = this.game.world!;
    if (d.stop) { w.dest = { id: 'airship-stop', name: d.name, p: this.pos, stop: { seconds: d.stop.seconds, onward: d.stop.onward } }; return; }
    nextDest(w, d);
    if (w.dest && this.bias === d.p) this.bias = null;   // the last stretch's pull would hold it here
  }

  /** Near the destination: how close it has got lately (nearStalled). */
  private nearGoal: { id: string; best: number; t: number } | null = null;
  /** What the autopilot walked toward last (autopilot's `why`): only time spent on the way there counts as stalling. */
  private aimWhy: string = 'free';

  /**
   * Within NEAR_GOAL tiles of the destination, true once the party has got no NEAR_GAIN tiles closer
   * for NEAR_STALL seconds of free walking (a fight, a rest, a scene or a pause restarts the window).
   */
  private nearStalled(id: string, left: number): boolean {
    if (left > LAST_STRETCH) { this.nearGoal = null; return false; }
    const ng = this.nearGoal;
    if (!ng || ng.id !== id) { this.nearGoal = { id, best: left, t: this.clock }; return false; }
    const busy = !!this.battle || this.resting || !!this.opening || !!this.vscene || !!this.travel || !!this.flight || !!this.defeat
      || !!this.arrival || !!this.chat || !!this.inside || this.clock < this.pauseUntil || this.clock < this.manualUntil
      // Turned aside (a traveller to greet, a chest, a foe, a wander): not pressing on toward the place.
      || (this.aimWhy !== 'dest' && this.aimWhy !== 'route');
    if (busy || left < ng.best - NEAR_GAIN) { ng.best = Math.min(ng.best, left); ng.t = this.clock; return false; }
    if (this.clock - ng.t < (left <= NEAR_GOAL ? NEAR_STALL : FAR_STALL)) return false;
    ng.t = this.clock;   // told once per window: a place it cannot go into yet is tried again a window later
    return true;
  }

  /**
   * Go into the destination's place now (arrived at its door, or as near as the ground allows): the
   * same rules as walking onto it (discover: not cleared, not just left, no foe in the way).
   */
  /**
   * A first visit to a place walked straight into (an armory or quest step at the door) counts as its
   * discovery, as walking onto it does. Walled towns and castles (huge landmarks) keep the party a few
   * tiles off the place spot when it goes in, so it never reaches PLACE_REACH first. discover() may
   * take the party in itself (a town visit): callers check `inside` before going in again.
   */
  private firstVisit(id: string) {
    if (this.inside || this.explorer.known(id)) return;
    const q = this.walkChart.pois.find(x => x.id === id);
    if (q) this.discover(q, Date.now());
  }

  private enterDest(id: string): boolean {
    if (this.inside || this.battle || this.travel || this.defeat || this.flight || this.vscene || this.opening || this.resting) return false;
    const q = this.walkChart.pois.find(x => x.id === id);
    if (!q || !ENTERABLE.has(q.kind) && !this.hallAt(q)) return false;
    this.discover(q, Date.now());
    return !!this.inside;
  }

  /**
   * A held stop at a dungeon (the story's boss step) the party cannot go into right now: cleared
   * already (quests/engine.ts syncCleared moves the quest on) or left unbeaten under REENTER s ago.
   * Within 40 tiles of it the party is "there": it trains round about, no steering at the door
   * (the door on a mountain was walked into again and again), no travel banner (travelDest).
   */
  private destParked(d: NonNullable<WorldSave['dest']>, left = angle(this.pos, d.p) * RADIUS): boolean {
    if (!d.hold || d.armory || d.vehicle || left > 40) return false;
    const kind = placeById(this.game.seed, d.id)?.kind ?? this.walkChart.pois.find(x => x.id === d.id)?.kind;
    if (!kind || !ENTERABLE.has(kind)) return false;
    if (this.game.world!.interiors?.[d.id]?.b) return true;
    const last = this.explorer.found[d.id] ?? 0;
    return Date.now() - last < REENTER * 1000;
  }

  /** At an airship stop: the place is reached, and the party looks round it until the stop's time is up. */
  get lookingRound() {
    const st = this.game.world!.dest?.stop;
    return !this.flight && !!st && st.walk === undefined;
  }

  /**
   * Where the travel banner says the party is walking (main.ts hudDest): the destination, except
   * while inside it, held near a dungeon it cannot go back into yet (destParked), or already there
   * and looking round before the airship flies on (lookingRound).
   */
  get travelDest() {
    const d = this.game.world!.dest;
    if (!d || !Array.isArray(d.p)) return d ?? null;
    if (this.inside?.plan.id === d.id) return null;
    if (!this.inside && this.destParked(d)) return null;
    if (this.lookingRound) return null;
    return d;
  }

  private autopilot(idle: boolean) {
    // [ports] Under sail the voyage keeps the course (sail): no detours, chests or walks to steer for.
    if (this.aboard) { if (this.clock >= this.nextDangerCheck) { this.nextDangerCheck = this.clock + 1; this.power = partyPower(this.game); } return 0; }
    if (this.clock >= this.nextDangerCheck) {
      this.nextDangerCheck = this.clock + 1;
      this.power = partyPower(this.game);
      if (idle) this.avoidDanger();
      // Holding a steered heading: no quest doors and no arriving at the story's places on the way.
      if (!this.hold) this.questDoor();
      if (this.inside) return 0;
      if (!this.hold) this.steerToDest(idle);
      this.checkStuck(idle || !!this.hold);
      this.checkLaps(idle);
      this.checkUnstuck(idle);   // (a held heading is the player steering: no walking time)
      const cd = this.campDetour, hg = this.healGoal;
      if (idle && hg) {
        // Off to heal (vitals.ts needsCare): straight for the church, camp or spring.
        this.pole = norm(cross(this.pos, bearingTo(this.pos, hg.p)));
        this.game.world!.pole = this.pole;
      } else if (idle && cd && !this.pathHold) {
        // Detour to a camp: turn the intended circle toward it (not while on a mountain path).
        const want = norm(cross(this.pos, bearingTo(this.pos, cd.p)));
        this.pole = norm([0, 1, 2].map(i => this.pole[i] * 0.7 + want[i] * 0.3) as V3);
        this.game.world!.pole = this.pole;
      } else if (idle && this.bias && angle(this.pos, this.bias) * RADIUS > 3) {
        // A module's heading bias drifts the intended circle a little each second; drag overrides.
        const want = norm(cross(this.pos, bearingTo(this.pos, this.bias)));
        this.pole = norm([0, 1, 2].map(i => this.pole[i] * 0.94 + want[i] * 0.06) as V3);
        this.game.world!.pole = this.pole;
      }
    }
    const sh = this.shove;
    if (sh && (this.hold || this.clock >= sh.until || angle(sh.q, this.pos) * RADIUS < 1.6)) this.shove = null;
    else if (sh) {
      this.wander = null;
      this.decideNote('target', 'target', 'shove: fixed heading');
      return this.steerToward(sh.q, 'goal');
    }
    const hold = this.hold;
    if (hold) {
      // Steering hold (steerhold.ts): keep to the steered great circle (nothing else bends it meanwhile:
      // a story walk, a detour given up), round water, lava and cliffs by the chart route and, past a
      // range wider than the chart, the long route toward the heading.
      this.pole = hold.pole; this.game.world!.pole = this.pole;
      this.wander = null;
      this.updateLong();
      // On a mountain path as the autopilot is (hairpins turned on the spot, never aiming back down the last
      // leg): without it a held heading walked up and down the same switchback (Todd 2026-12-20).
      this.updateClimb();
      const way = this.longOn ? this.longRoute!.waypoint(this.pos, q => this.reachable(q, 1.6)) : null;
      const target = way ?? this.intendedPoint(40);
      const v = holdView(hold, this.pos, this.planet.spawn);
      this.decideNote('target', 'target', `${way ? 'route' : 'free'}: held heading ${v.label.replace(/^Heading /, '')}${way ? ' (long route waypoint)' : ''}`);
      return this.steerToward(target, way ? 'route' : 'free');
    }
    let target: V3 = this.intendedPoint(40);
    let why: Purpose = this.game.world!.dest ? 'dest' : 'free';
    let label = this.game.world!.dest ? `toward ${this.game.world!.dest.name}` : 'free roam';
    let meander = 0;
    const dest = this.game.world!.dest;
    if (idle) this.updateLong();
    this.updateClimb();
    if (idle) {
      // [t399u] Only a group worth fighting (or one that caught the party) pulls it off its way;
      // a chaser it can outrun, or a group too dangerous to face, it turns away from.
      const e = this.enemy, climbing = !!this.pathHold;
      const goal = this.climbGoal(this.treasure?.tapped && !e?.tapped ? this.treasure : e && this.worthFighting(e) ? e : this.treasure);
      // A group it will not fight (passed up, fled from or left behind) is walked round, never through.
      const shy = e && !e.swat && !this.worthFighting(e) && angle(e.p, this.pos) * RADIUS < 10 ? e : null;   // [level-gap] no stepping round a foe it swats
      // A dungeon it cannot go back into yet (destParked): it trains round about, so no way on toward
      // it either (round a range that long route went far past the 40 tiles, and the banner came back).
      const parked = !!dest && Array.isArray(dest.p) && this.destParked(dest);
      if (parked && (this.longOn || this.detourSide || this.bent)) this.endDetour();
      const way = this.longOn && !parked ? this.longRoute!.waypoint(this.pos, q => this.reachable(q, 1.6)) : null;
      const folk = this.chat || climbing ? null : this.npcGoal();
      // [talk-zoom] Someone right by the way is greeted before a chest or a fight it has not been told to go for
      // (Todd 2026-12-13: "the person is turning towards them and watches them, but the party just walks away").
      const greetFirst = folk && !goal?.tapped && angle(folk.p, this.pos) * RADIUS <= NPC_NEAR + (this.greeting === folk.id ? 3 : 0);   // a little give once on the way (they amble)
      this.greeting = greetFirst ? folk.id : null;
      const ship = dest && !this.healGoal && !this.campDetour && this.game.world!.airship
        && angle(this.pos, this.game.world!.airship.p) * RADIUS < 40 && this.shipGoal(dest);
      if (ship && !goal?.tapped) { target = ship; why = 'goal'; this.seekTarget = ship; this.wander = null; label = 'board airship'; }
      else if (greetFirst) { target = folk.p; why = 'goal'; this.seekTarget = folk.p; this.wander = null; label = `talk to ${folk.name} (on the way)`; }
      else if (goal && pullsParty(goal as { tapped?: boolean }, angle(goal.p, this.pos) * RADIUS)) { target = goal.p; why = 'goal'; this.seekTarget = goal.p; label = goal === this.treasure ? 'chest' : `fight ${(goal as Target).name}`; }
      else if (this.healGoal && angle(this.healGoal.p, this.pos) * RADIUS < 40) { target = this.healGoal.p; why = 'goal'; this.wander = null; label = `heal at ${this.healGoal.name}`; }   // the last stretch to the healer
      else if (folk) { target = folk.p; why = 'goal'; this.seekTarget = folk.p; this.wander = null; label = `talk to ${folk.name}`; }   // [npc-talk] go and say hello
      else if (!climbing && this.campDetour && angle(this.campDetour.p, this.pos) * RADIUS < 40) { target = this.campDetour.p; why = 'goal'; this.wander = null; label = `camp ${this.campDetour.name}`; }   // the last stretch to the camp
      else if (way) { target = way; why = 'route'; this.wander = null; label = 'long route waypoint'; }   // round a big range: the long route's next waypoint
      // Resting in an explored area (Todd 2026-12-16): near its heart the party roams (wander, below)
      // rather than aim at the heart itself, which, never standing still, it only ever circled.
      else if (dest && Array.isArray(dest.p) && angle(dest.p, this.pos) * RADIUS < 40 && !this.destParked(dest) && !this.restRoaming(dest)) { target = dest.p; label = `last stretch to ${dest.name}`; }   // the last stretch: route right to it
      else if (!parked && (this.detourSide || this.bent || (this.path.length && this.pathFor === 'course'))) { this.wander = null; label += ' (detour)'; }   // walking round a range: no side trips until the way on is open
      else if (!parked && (this.checkCourse(target, why), this.detourSide || this.bent)) { this.wander = null; label += ' (detour)'; }
      else if (climbing) { this.wander = null; label += ' (on the mountain path)'; }   // [mountain-wide] up or down the switchback, no side trips
      else {
        const w = this.wander;
        const reached = w && angle(this.pos, w.p) * RADIUS < 1.6;
        if (reached) this.reachWander(w!);
        if (!w || reached || this.clock > w.until) this.wander = this.pickWander();
        if (this.wander) { target = this.wander.p; why = 'wander'; label = `wander to ${this.wander.label}`; }
        // Gentle curves instead of ruler-straight lines.
        meander = 0.2 * Math.sin(this.clock * 0.55 + (this.game.seed % 7)) + 0.1 * Math.sin(this.clock * 1.37);
      }
      const b = shy && this.berth(shy, target);
      if (b) { target = b; why = 'goal'; meander = 0; label = `berth ${shy!.name} on the ${shy!.berthSide! > 0 ? 'right' : 'left'} (then ${label})`; }
      this.decideNote('target', 'target', `${why}: ${label}`);
    }
    this.aimWhy = why;
    return this.steerToward(target, why) + meander;
  }

  /** [mountain-wide] Held to a mountain path (see CLIMB_GRADE): since when, last seen on the trail, and when it may hold again. */
  /** Index of the path node nearest the party. */
  private nearestNode() {
    let best = 0, bd = Infinity;
    for (let i = 0; i < this.path.length; i++) { const d = angle(this.pos, this.path[i]); if (d < bd) { bd = d; best = i; } }
    return best;
  }
  /** [mountains-wide] No route planned for the climb ahead (reliefAhead) before this clock. */
  private reliefFree = 0;
  /** [mountains-wide] Walking pace on the slope underfoot (1 / path.ts slopeCost, eased). */
  private slopePace = 1;
  private pathHold: { since: number; lastOn: number } | null = null;
  private climbAt = 0;
  private climbFree = 0;
  /** Four times a second: is the party on a mountain path (climbing or coming down)? */
  private updateClimb() {
    if (this.clock < this.climbAt) return;
    this.climbAt = this.clock + 0.25;
    const free = !this.boat && !this.flight && !this.inside && !this.travel;
    const t = tileOf(this.pos), m = free ? mountainTrailAt(this.game.seed, t.face, t.i, t.j) : { on: false, grade: 0 };
    const c = this.pathHold;
    if (c) {
      if (m.on) c.lastOn = this.clock;
      const why = !free ? 'left the ground' : this.clock - c.lastOn > CLIMB_OFF ? 'off the mountain path (top or bottom)' : this.stuckLevel >= 2 ? 'stuck: let go' : this.clock - c.since > CLIMB_MAX ? 'held too long: let go' : '';
      if (!why) return;
      this.pathHold = null;
      this.nextChest = Math.max(this.nextChest, this.clock + 3);
      if (why.endsWith('let go')) this.climbFree = this.clock + CLIMB_REST;
      this.decide('climb', why);
    } else if (m.on && m.grade >= CLIMB_GRADE && this.clock >= this.climbFree) {
      this.pathHold = { since: this.clock, lastOn: this.clock };
      this.wander = null;
      if (this.treasure && !this.treasure.tapped) { this.treasure = null; this.nextChest = Math.max(this.nextChest, this.clock + 3); }
      this.decide('climb', 'on a mountain path: no side trips until the top or the bottom');
    }
  }
  /**
   * The side goal the autopilot may take while on a mountain path: anything tapped; a foe only close by
   * and about straight along the way (on the path, not up on the next tier); no untapped chest.
   */
  private climbGoal<T extends { p: V3; tapped?: boolean }>(goal: T | null): T | null {
    if (!goal || !this.pathHold || goal.tapped) return goal;
    if (goal === (this.treasure as unknown)) return null;
    return angle(goal.p, this.pos) * RADIUS < CLIMB_FOE && this.reachable(goal.p, 1.3) ? goal : null;
  }

  /**
   * Next wandering waypoint (design §3, rev 3): unvisited places and natural features (groves,
   * lakeshores, beaches, hilltops, meadows, sometimes the trail between towns) within ~40 tiles,
   * mostly within 80 degrees of the intended heading so travel still trends the chosen way.
   */
  private pickWander() {
    const p = this.pos, seed = this.game.seed, chart = this.walkChart;
    const fi = norm(cross(this.pole, p)), ri = rightOf(p, fi);
    const limit = dangerLimit(this.power, farming(this.game.world!, this.power));
    const n = ++this.wanderCount;
    const roads = hash(seed, n, 41) % 4 === 0;
    const rel = (q: V3) => { const d: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; return Math.atan2(dot(d, ri), dot(d, fi)); };
    const recent = (q: V3) => this.recentWander.some(r => angle(r, q) * RADIUS < 8);
    // Round about a dungeon it cannot go back into yet (destParked): spots near it, not off past the 40 tiles.
    const dd = this.game.world!.dest, near = dd && Array.isArray(dd.p) && this.destParked(dd) ? dd.p : null;
    const astray = (q: V3) => !!near && angle(q, near) * RADIUS > 30;
    let best: { p: V3; label: string; feature: boolean; score: number } | null = null;
    const offer = (q: V3, label: string, feature: boolean, score: number) => { if (!best || score > best.score) best = { p: q, label, feature, score }; };
    // [t416u] In the secret isle's mist the idle boat drifts toward it until it is found.
    const drift = this.boat ? isleDrift(seed, p, this.explorer.known(ISLE_ID)) : null;
    if (drift) return { p: drift, label: 'the mist', feature: false, until: this.clock + 40 / SPEED * 2 + 6 };
    // (Natural caves too, until they have been explored.)
    for (const q of [...chart.pois, ...this.cavesNear().filter(c => !this.hallClaimed(c.id))]) {
      if (q.kind === 'lair' || this.shardTaken(q) || this.hallLeft(q.id)) continue;
      const d = angle(q.p, p) * RADIUS, a = Math.abs(rel(q.p));
      if (d < 3 || d > 45 || a > 1.9 || recent(q.p) || astray(q.p)) continue;
      const known = this.hallClaimed(q.id);
      if (danger(seed, q.p, this.planet.spawn) > limit) continue;
      // A 3D landmark's middle is solid monument: go to its edge on the party's side (inside its discovery reach).
      const foot = this.footOf(q), k = foot ? Math.min(1, (foot + 1.2) / d) : 0;
      const qp = k ? norm([q.p[0] + (p[0] - q.p[0]) * k, q.p[1] + (p[1] - q.p[1]) * k, q.p[2] + (p[2] - q.p[2]) * k] as V3) : q.p;
      if (!this.reachable(qp, 1.8)) continue;
      offer(qp, q.name, false, (known ? 1.5 : 8) - a * 1.5 - d * 0.04 + (hash(seed, n, d | 0) % 100) / 60);
    }
    for (let k = 0; k < 28; k++) {
      const h = hash(seed, n * 64 + k, 43);
      const wide = h % 7 === 0;
      const a = ((h >>> 3) % 1000 / 1000 - 0.5) * 2 * (wide ? 2.6 : 1.4);
      const dist = 10 + (h >>> 13) % 27;
      const q = walk(p, turn(p, fi, a), dist).p;
      const c = chart.toChart(q);
      if (!c || c.x < 2 || c.y < 2 || c.x >= PLAN_WIN - 2 || c.y >= PLAN_WIN - 2) continue;
      const cx = Math.floor(c.x), cy = Math.floor(c.y), t = chart.tiles[cy * PLAN_WIN + cx];
      if (BLOCKED[t] || (WATER[t] && !this.boat) || recent(q) || astray(q)) continue;
      // Never a side trip up a mountainside (Todd 2026-12-12: up the slope, nowhere to go, back down),
      // nor to a spot only a long way round can reach (a ledge, the far side of a river).
      if (this.climbTo(q) > WANDER_CLIMB || !this.reachable(q, 1.6)) continue;
      let water = 0, mount = 0, forest = 0, road = 0;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
        const u = chart.tiles[(cy + j) * PLAN_WIN + cx + i];
        if (WATER[u]) water++; else if (u === Tile.Mountain || u === Tile.Cliff) mount++; else if (u === Tile.Forest) forest++; else if (u === Tile.Road) road++;
      }
      let label = 'open country', score = 1;
      if (!WATER[t] && water > 2) { label = t === Tile.Sand ? 'a quiet beach' : 'a lakeshore'; score = 4; }
      else if (mount > 3) { label = 'a hilltop'; score = 4; }
      else if (forest > 5 && t !== Tile.Forest) { label = 'a grove'; score = 3.5; }
      else if (t === Tile.Flowers) { label = 'a meadow'; score = 3; }
      else if (roads && (t === Tile.Road || road > 3)) { label = 'the trail'; score = 3.5; }
      if (danger(seed, q, this.planet.spawn) > limit) score -= 10;
      offer(q, label, true, score - Math.abs(a) * 1.2 + (h >>> 24) % 100 / 50);
    }
    if (!best) return null;
    const b = best as { p: V3; label: string; feature: boolean; score: number };
    this.recentWander.unshift(b.p);
    this.recentWander.length = Math.min(this.recentWander.length, 6);
    return { p: b.p, label: b.label, feature: b.feature, until: this.clock + angle(b.p, p) * RADIUS / SPEED * 2 + 6 };
  }

  /** Arrived at a wandering waypoint: a short look around, and now and then a find (design §3, rev 3). */
  private reachWander(w: { p: V3; label: string; feature: boolean }) {
    if (!w.feature) return;
    const g = this.game;
    this.pauseUntil = this.clock + 1;
    const roll = hash(g.seed, this.wanderCount, 47) % 100;
    // (A find used to be a chest now and then, out on the hilltop or meadow: chests are at places now, chestSites.ts.)
    if (roll >= 8 && roll < 14) {
      const xp = xpMinutesHere(g, XP_MINUTES.wander);   // repeatable: fades in outgrown lands
      earnXp(g, xp, 'wander');
      this.rewardFloats.push({ text: xpFloatText(g, xp, format), color: xp > 0 ? '#9ff0c8' : '#b8b8c8', age: 0, x: 0, y: 0 });
      // The +XP float is the whole story: no "Stopped at a hilltop" toast (routine, GB-116 audit).
    }
    // No bubble for an ordinary waypoint (just walking by "a meadow" is not news).
  }

  /**
   * Turn toward target, routing round mountains, cliffs and rivers (design §3, t388u). A clear line
   * walks straight; otherwise a route on the chart (planRoute) is followed, aiming at its farthest
   * node in plain sight. Obstacles wider than the chart are walked round one way (detourSide) until
   * the way on opens; a party that walks but gets nowhere re-plans, and after two stalls tries the
   * other way. With no way through, the party goes as close as it can and says so.
   */
  private steerToward(target: V3, why: Purpose = 'free') {
    const chart = this.walkChart;
    const pc = chart.toChart(this.pos);
    const tc = pc && chart.toChart(target);
    let aim = target;
    if (pc && tc) {
      // The whole line to the target (to the chart's edge if it lies beyond) must be clear to walk
      // straight: a route taken round a range is kept until the way on is plainly open.
      const clear = this.lineOpen(pc, tc);
      const stalled = this.stalled();
      if (!clear || this.detourSide || stalled) {
        const moved = !this.pathTarget || dot(this.pathTarget, target) < Math.cos(4 / RADIUS);
        const stale = stalled || moved || !this.path.length || this.clock - this.pathAt > (this.detourSide ? 2 : 3);
        if (stale) this.plan(pc, tc, target, why);
        // Aim at the farthest path node in clear line of sight (looked for 5 times a second).
        if (stale || this.clock >= this.aimAt || !this.aim) {
          this.aimAt = this.clock + 0.2;
          this.aim = null;
          // [mountain-wide] On a mountain path never aim back at a node behind the nearest one: round a
          // hairpin the sight lines flicker, and aiming back up the last leg had the party loop there.
          const from = this.pathHold ? this.nearestNode() : 0;
          // Never the node the party stands on (or one within a tile of it) unless it is the last: aiming
          // at its own cell, it circled there on the spot (mountains-wide: seed 7, 25 s spinning).
          const far = (i: number) => i === this.path.length - 1 || angle(this.path[i], this.pos) * RADIUS > AIM_MIN;
          // A near node in sight in another cell (the corner of a hairpin, a tile off) when no far one is:
          // aiming past it at a node behind a wall of rock had the party slide up the wrong leg (seed 5).
          let near = -1;
          for (let i = this.path.length - 1; i >= from; i--) {
            const c = chart.toChart(this.path[i]);
            if (!c || !lineClear(this.waterNow().walk, PLAN_WIN, pc.x, pc.y, c.x, c.y, undefined, true)) continue;
            if (far(i)) { this.aim = this.path[i]; break; }
            if (near < 0 && (Math.floor(c.x) !== Math.floor(pc.x) || Math.floor(c.y) !== Math.floor(pc.y))) near = i;
          }
          if (!this.aim && near >= 0) this.aim = this.path[near];
          // None in clear sight: the next node on the way past the party's own (the planner found that step walkable).
          if (!this.aim && this.path.length > 1) {
            // It slid off its route (a corner of steep steps): plan again from here within half a second, not
            // after the usual 3 s of pressing at a wall (Todd 2026-12-20: to and fro on a mountainside).
            if (this.pathHold) this.pathAt = Math.min(this.pathAt, this.clock - (this.detourSide ? 1.5 : 2.5));
            let i = Math.max(1, from);
            while (i < this.path.length - 1 && !far(i)) i++;
            this.aim = this.path[i];
          }
        }
        if (this.aim) aim = this.aim;
      } else {
        this.path = [];
      }
    }
    const l = this.local(aim);
    // Walking up to a chest or foe close by: arrive (slow, turn sharp or on the spot; seek.ts). Round
    // an obstacle it seeks each path node; the last stretch (the node next to it) seeks the target
    // itself, so the party never circles a cell centre just out of reach.
    if (target === this.seekTarget && angle(target, this.pos) * RADIUS < ARRIVE) {
      const last = aim === target || angle(aim, target) * RADIUS < 1.2;
      const s = last ? seek(this.local(target).side, this.local(target).fwd) : seek(l.side, l.fwd);
      this.seekPace = s.pace; this.seekSharp = true;
      return s.turn;
    }
    if (Math.hypot(l.side, l.fwd) < 0.3) return 0;
    // [mountain-wide] A hairpin on a mountain path: turn round (nearly on the spot) before walking on,
    // so the turning arc does not carry the party up the other leg.
    const bearing = Math.atan2(l.side, l.fwd);
    if (this.pathHold && aim !== target && Math.abs(bearing) > HAIRPIN_A) {
      this.seekPace = clamp(1 - (Math.abs(bearing) - HAIRPIN_A) / 0.6, 0, 1); this.seekSharp = true;
    }
    return clamp(bearing * 2, -1, 1);
  }

  /** No blocked cell on the straight line from pc toward tc, as far as the chart's edge. */
  private lineOpen(pc: { x: number; y: number }, tc: { x: number; y: number }) {
    const ex = tc.x - pc.x, ey = tc.y - pc.y, lo = 1, hi = PLAN_WIN - 1.001;
    let k = 1;
    if (pc.x + ex > hi) k = Math.min(k, (hi - pc.x) / ex); else if (pc.x + ex < lo) k = Math.min(k, (lo - pc.x) / ex);
    if (pc.y + ey > hi) k = Math.min(k, (hi - pc.y) / ey); else if (pc.y + ey < lo) k = Math.min(k, (lo - pc.y) / ey);
    k = Math.max(0, k);
    return lineClear(this.waterNow().walk, PLAN_WIN, pc.x, pc.y, pc.x + ex * k, pc.y + ey * k, undefined, true);
  }

  /**
   * While on side trips (wandering), look along the course every few seconds: if a range is in the
   * way and getting past it is a real detour, the detour (and the long route) takes over from the
   * side trips. A small obstacle is left for the walk to step round when it gets there.
   */
  private checkCourse(target: V3, why: Purpose) {
    if (this.clock < this.courseAt) return;
    this.courseAt = this.clock + 3;
    const pc = this.walkChart.toChart(this.pos), tc = pc && this.walkChart.toChart(target);
    if (!pc || !tc || this.lineOpen(pc, tc)) return;
    const keep = { path: this.path, pathTarget: this.pathTarget, pathAt: this.pathAt, pathFor: this.pathFor };
    this.plan(pc, tc, target, why);
    if (!this.detourSide && !this.bent) Object.assign(this, keep);
  }

  /** Stuck detector: where the party stood when the current window started, and how far it has escalated. */
  private stuckRef: { p: V3; t: number } | null = null;
  /** The long window (STUCK_LONG): back and forth between two goals, a few tiles each way, gets nowhere either. */
  private stuckLong: { p: V3; t: number } | null = null;
  private stuckLevel = 0;
  /** Resting in an explored area: walking back to its heart (out past REST_ROAM, until within a third of it). */
  private restBack = false;
  /** Resting in an explored area and free to roam near its heart (not walking back to it): see REST_ROAM. */
  private restRoaming(d: NonNullable<WorldSave['dest']>) {
    if (d.stop && d.stop.walk === undefined) return true;  // the timer, not distance from the landing, ends this walk
    if (d.id !== 'explore:rest' || !Array.isArray(d.p)) return false;
    const left = angle(d.p, this.pos) * RADIUS;
    if (left > REST_ROAM) { if (!this.restBack) this.wander = null; this.restBack = true; }
    else if (left < REST_ROAM / 3) this.restBack = false;
    return !this.restBack;
  }
  /** Escalated past every re-plan and still circling: walk one fixed heading for a few seconds (shove). */
  private shove: { q: V3; until: number } | null = null;
  /** Shoves so far (each tries the next heading round, so a dead end is not tried twice in a row). */
  private shoves = 0;
  private stuckSeen = -1;
  /** Ground covered (tiles, summed per frame) since each stuck window began, and the last frame's position. */
  private stuckWalk = 0;
  private stuckWalkLong = 0;
  private stuckPrev: V3 | null = null;

  /**
   * Stuck detector (Todd 2026-12-11: the party "keeps walking, turning around and spinning in place
   * without getting anywhere"). stalled() only notices walking into a wall: turning in place, or
   * walking back and forth between two targets, never counted. This looks at net progress instead:
   * free to walk for STUCK_WINDOW seconds and yet within STUCK_NET tiles of where it was, the party
   * is stuck, and each window without progress escalates one step: replan; a wider berth on the
   * other side / drop the side trip; then deal with the group in the way (fight it if it is no
   * danger and the party is not off to heal, else walk on through it); then drop every side goal.
   */
  private checkStuck(idle: boolean) {
    const free = this.walkFree(idle);
    // A pause (a look round, a talk) restarts the windows; only a real change of scene starts over.
    // Not looked at for a while (a fight, a drag, a scene: the autopilot was not running): start afresh.
    const gap = this.clock - this.stuckSeen > 2.5;
    this.stuckSeen = this.clock;
    if (gap) this.stuckLevel = 0;
    const step = this.stuckPrev && free ? angle(this.stuckPrev, this.pos) * RADIUS : 0;
    this.stuckPrev = this.pos;
    if (!free || gap || !this.stuckRef || !this.stuckLong) { this.stuckRef = this.stuckLong = { p: this.pos, t: this.clock }; this.stuckWalk = this.stuckWalkLong = 0; return; }
    if (step < 20) { this.stuckWalk += step; this.stuckWalkLong += step; }   // (a warp or a jump is not ground walked)
    if (this.clock - this.stuckLong.t >= STUCK_LONG) {
      const net = angle(this.stuckLong.p, this.pos) * RADIUS, walked = this.stuckWalkLong;
      this.stuckLong = { p: this.pos, t: this.clock }; this.stuckWalkLong = 0;
      if (net < Math.max(STUCK_LONG_NET, STUCK_EFFICIENCY * walked)) { this.stuckRef = { p: this.pos, t: this.clock }; this.stuckWalk = 0; this.escalateStuck(++this.stuckLevel, net, STUCK_LONG); return; }
    }
    if (this.clock - this.stuckRef.t < STUCK_WINDOW) return;
    const net = angle(this.stuckRef.p, this.pos) * RADIUS, walked = this.stuckWalk, need = Math.max(STUCK_NET, STUCK_EFFICIENCY * walked);
    this.stuckRef = { p: this.pos, t: this.clock }; this.stuckWalk = 0;
    if (net >= need) {
      // Progress over the short window; a long window going nowhere keeps the level it reached.
      if (this.stuckLevel && this.clock - this.stuckLong.t < STUCK_WINDOW * 1.5) return;
      if (this.stuckLevel && angle(this.stuckLong.p, this.pos) * RADIUS < Math.max(STUCK_NET * 2, STUCK_EFFICIENCY * this.stuckWalkLong)) return;
      if (this.stuckLevel) this.decide('stuck', `moving again (${net.toFixed(1)} tiles in ${STUCK_WINDOW} s)`);
      this.stuckLevel = 0;
      return;
    }
    this.escalateStuck(++this.stuckLevel, net, STUCK_WINDOW);
  }

  /** Free to walk on its own: no fight, scene, stop, chat, rest or held stop at the destination (checkStuck, checkUnstuck). */
  private walkFree(idle: boolean) {
    const d = this.game.world!.dest;
    const atDest = !!d && Array.isArray(d.p) && (angle(d.p, this.pos) * RADIUS < 6 && (!!d.hold || d.id === 'explore:rest' || !!d.armory || !!d.vehicle) || this.destParked(d));
    return idle && !this.battle && !this.resting && !this.opening && !this.vscene && !this.arrival && !this.chat && !this.flight
      && !this.travel && !this.lookout && !this.inside && !this.defeat && this.clock >= this.pauseUntil && !atDest;
  }

  /** Stuck-party safety net: where the party's circle is centred, free walking seconds spent in it, and when it was last looked at. */
  private unstuck: { p: V3; secs: number; seen: number } | null = null;

  /**
   * Stuck-party safety net (UNSTUCK_SECS): the stuck detector only re-plans, and when that never gets
   * the party out (a range it cannot pass, a loop on a path) the game is over, as the player cannot
   * steer it out. Leaving the circle by any means (walking, a fight's chase, a warp) starts it afresh.
   */
  private checkUnstuck(idle: boolean) {
    const u = this.unstuck;
    // Leaving the circle, or a long break from walking (a town visit, a rest: real progress), starts afresh.
    if (!u || angle(u.p, this.pos) * RADIUS > UNSTUCK_RADIUS || this.clock - u.seen > 30) { this.unstuck = { p: this.pos, secs: 0, seen: this.clock }; return; }
    // Called about once a second; a longer gap (paused, a scene) is not walking time.
    const dt = Math.min(this.clock - u.seen, 2);
    u.seen = this.clock;
    if (!this.walkFree(idle)) return;
    u.secs += dt;
    if (u.secs >= UNSTUCK_SECS) this.warpUnstuck(u.p, u.secs);
  }

  /** Warp a stuck party aside to open ground it can walk on from; log it (decision log, analytics). */
  private warpUnstuck(centre: V3, secs: number) {
    const w = this.game.world!, d = w.dest, from = this.pos;
    const to = d && Array.isArray(d.p) ? d.p : this.healGoal?.p;
    // The way on if there is one (often round the far side of what blocked it), else sideways.
    const prefer = to && angle(to, from) * RADIUS > 1 ? bearingTo(from, to) : rightOf(from, w.f);
    const land = unstuckSpot(this.game.seed, from, prefer, UNSTUCK_HOP_MIN, UNSTUCK_HOP_MAX);
    this.unstuck = { p: this.pos, secs: 0, seen: this.clock };
    if (!land || !this.mayHop(from, land)) { this.decide('unstuck', `stuck ${Math.round(secs)} s within ${UNSTUCK_RADIUS} tiles, but no open ground within ${UNSTUCK_HOP_MAX} tiles`); return; }
    const hop = angle(from, land) * RADIUS;
    const fmt = (p: V3) => p.map(v => v.toFixed(5)).join(',');
    this.decide('unstuck', `stuck ${Math.round(secs)} s within ${UNSTUCK_RADIUS} tiles of ${fmt(centre)}: warped ${hop.toFixed(1)} tiles from ${fmt(from)} to ${fmt(land)}`);
    console.warn(`[unstuck] party stuck ${Math.round(secs)} s at ${fmt(from)} (region ${this.region}); warped ${hop.toFixed(1)} tiles to ${fmt(land)}`);
    if (this.longOn) { this.longRoute?.cancel(); this.longOn = false; this.wantLong = -1; }
    this.endDetour(); this.campDetour = null; this.seekTarget = null;
    this.stuckLevel = 0; this.stuckRef = this.stuckLong = null;
    this.jump(land, to && angle(to, land) * RADIUS > 1 ? bearingTo(land, to) : tangent(land, w.f));
    this.unstuck = { p: this.pos, secs: 0, seen: this.clock };
    this.events.emit('party_unstuck', { secs: Math.round(secs), hop: Math.round(hop), regionId: this.region, from, to: land });
  }

  /** Lap watchdog (LAP_TILES): the ground walked on the way to the destination, and how much of it was walked before. */
  private laps: { id: string; goal: V3; best: number; crumbs: { p: V3; at: number }[]; walked: number; again: number; last: V3 } | null = null;
  private checkLaps(idle: boolean) {
    const d = this.game.world!.dest;
    if (!d || !Array.isArray(d.p) || d.id.startsWith('explore') || d.id === EXPLORE_GO) { this.laps = null; return; }
    // (The walk to the parked airship or to the ship has its own goal: its distance counts then.)
    const goal = this.shipGoal(d as { id: string; p: V3 }) ?? this.seaGoal(d as { id: string; p: V3 }) ?? d.p, left = angle(goal, this.pos) * RADIUS;
    let l = this.laps;
    if (!l || l.id !== d.id || angle(l.goal, goal) * RADIUS > 20) { this.laps = { id: d.id, goal, best: left, crumbs: [], walked: 0, again: 0, last: this.pos }; return; }
    const step = angle(l.last, this.pos) * RADIUS;
    l.last = this.pos;
    if (step > 20) { l.crumbs = []; l.again = 0; l.best = left; return; }   // a warp, a flight
    // A detour of its own choosing (to heal, a heading the player holds) is no lap.
    if (this.hold || this.healGoal || this.campDetour || !this.walkFree(idle)) return;
    l.walked += step;
    // Well on from where it was last helped: that help worked, and counts no more.
    if (this.overs.id === d.id && this.overs.n && angle(d.p, this.pos) * RADIUS < this.overs.best - 30) this.overs.n = 0;
    if (left < l.best - LAP_GAIN) { l.best = left; l.again = 0; }
    if (l.crumbs.some(c => l!.walked - c.at > LAP_GAP && angle(c.p, this.pos) * RADIUS < LAP_NEAR)) l.again += step;
    else if (!l.crumbs.length || angle(l.crumbs[l.crumbs.length - 1].p, this.pos) * RADIUS > LAP_NEAR) { l.crumbs.push({ p: this.pos, at: l.walked }); if (l.crumbs.length > 300) l.crumbs.shift(); }
    const L = this.longRoute, sure = this.longOn && !!L && L.fine && L.plan?.kind === 'goal' && this.clock - this.longSince < 20;
    if (l.again < (sure ? LAP_CAP : LAP_TILES)) return;
    this.helpOver(d as { id: string; name: string; p: V3 }, goal, `${Math.round(l.again)} tiles over ground already walked, no nearer`);
    l.again = 0; l.crumbs = [];
  }

  /**
   * The party cannot get to its goal by itself: it goes round and round, or the goal is walled in by rock.
   * Plan from the goal back to the party (a few frames, stepOver): where that ends is ground the goal can be walked to from.
   * False when it has been helped too often on this way (OVER_MAX).
   */
  private over: { id: string; from: V3; goal: V3; L: LongRoute; why: string; walled: boolean } | null = null;
  private overs: { id: string; n: number; best: number } = { id: '', n: 0, best: Infinity };
  private helpOver(d: { id: string; name: string }, goal: V3, why: string, walled = false) {
    if (this.over) return true;
    if (!this.mayHelp(d.id)) return false;
    const L = (this.longRoute ?? new LongRoute(this.game.seed)).another();
    L.request(goal, this.pos, 0, true, [], this.routeWater(goal), true);
    this.over = { id: d.id, from: this.pos, goal, L, why, walled };
    this.decide('unstuck', `${why}: look for ground that leads to ${d.name}`);
    return true;
  }
  /** The plan climbs over rock where it may not (mayHop): plan again without. */
  private refuseOver(L: LongRoute) {
    const end = L.path[L.path.length - 1];
    if (!L.landing || (end && this.mayHop(end, L.landing))) return false;
    this.decide('long', 'the shortcut crosses blocked terrain: plan the way round');
    this.noClimb = this.climbKey();
    L.cancel(); this.longOn = false; this.wantLong = this.clock + 20; this.longAgain = 0;
    return true;
  }
  /** Counts one more time the party is helped over on the way to `id`: at most OVER_MAX. */
  private mayHelp(id: string) {
    if (this.overs.id !== id) this.overs = { id, n: 0, best: Infinity };
    const d = this.game.world!.dest;
    if (d && Array.isArray(d.p)) this.overs.best = Math.min(this.overs.best, angle(d.p, this.pos) * RADIUS);
    return this.overs.n < OVER_MAX && ++this.overs.n > 0;
  }
  private stepOver() {
    const o = this.over!, d = this.game.world!.dest;
    // Another goal, the player steering, or the party elsewhere by now (a chase, a wipe, a flight): the plan is no use.
    if (!d || d.id !== o.id || this.hold || angle(o.from, this.pos) * RADIUS > OVER_STRAY) { this.over = null; return; }
    if (!o.L.step(LONG_MS) || !this.walkFree(true)) return;   // (never in the middle of a rest, a talk or a scene)
    this.over = null;
    const p = this.pos, path = o.L.path, end = path[path.length - 1], kind = o.L.plan?.kind;
    let land: V3 | null = null;
    // A way there after all: some way along it. Walled in: the nearest ground on the goal's side of the wall.
    if (end && kind === 'goal') { for (let i = path.length - 1; i >= 0; i--) if (angle(path[i], p) * RADIUS >= OVER_HOP) { land = path[i]; break; } land ??= path[0]; }
    else if (end && kind === 'nearest' && o.L.sees) land = end;
    if (land && !this.mayHop(p, land)) land = null;
    // Further than a plan reaches, or no way over: open ground a little on, as any stuck party.
    if (!land && (kind !== 'nearest' || !o.L.sees)) land = unstuckSpot(this.game.seed, p, bearingTo(p, o.goal), UNSTUCK_HOP_MIN, UNSTUCK_HOP_MAX);
    if (!land || !this.mayHop(p, land)) {
      this.decide('unstuck', `no way over to ${d.name}`);
      if (o.walled) { this.overs.n = OVER_MAX; this.noWay(); }
      return;
    }
    this.hopTo(land, d.name, o.why, o.walled);
  }
  /** Set the party down at `land`, on the way to `name`; `climbed`: over rock with no path (said so). */
  private hopTo(land: V3, name: string, why: string, climbed: boolean) {
    const p = this.pos, d = this.game.world!.dest, hop = angle(p, land) * RADIUS;
    this.decide('unstuck', `${why}: helped over ${hop.toFixed(1)} tiles`);
    console.warn(`[unstuck] ${why}; helped over ${hop.toFixed(1)} tiles at ${this.dlogAt()} (region ${this.region})`);
    this.endDetour(); this.campDetour = null; this.seekTarget = null; this.deadEnds = []; this.lastLong = null;
    this.stuckLevel = 0; this.stuckRef = this.stuckLong = null; this.laps = null;
    this.jump(land, d && Array.isArray(d.p) && angle(d.p, land) * RADIUS > 1 ? bearingTo(land, d.p) : tangent(land, this.game.world!.f));
    this.unstuck = { p: this.pos, secs: 0, seen: this.clock };
    if (climbed) this.signals.toast({ title: 'Over the rocks', detail: `There is no path to ${name}, so the party climbs over.`, tap: true });
    this.events.emit('party_unstuck', { secs: 0, hop: Math.round(hop), regionId: this.region, from: p, to: land });
  }
  /** A party may be set down at `to` from `p`: open dry ground, and never a short cut over the sea, the Molten Sea or deep water it has no boat for. */
  private mayHop(p: V3, to: V3) {
    if (angle(p, to) * RADIUS > HOP_MAX) return false;
    const seed = this.game.seed, tile = (q: V3) => this.walkChart.globalTile(q).tile;
    if (this.walkChart.partyBlocked(to) || crossesMoat(seed, p, to) || crossesOcean(seed, p, to, 2) || onForgeIsle(seed, to) !== onForgeIsle(seed, p)) return false;
    const dist = angle(p, to) * RADIUS;
    if (dist < 1) return true;
    for (let s = 0, f = bearingTo(p, to); s <= dist; s++) {
      const q = walk(p, f, s).p, { tile: t, alt } = this.walkChart.globalTile(q);
      if (t === Tile.Lava || (t === Tile.Mountain && BLOCKED[partyTile(t, alt)])) return false;
      if (WATER[t] && !allowed(waterKindAt(seed, q, tile, x => elevation(seed, x)), this.vehicles, this.afloatOk)) return false;
    }
    return true;
  }

  private escalateStuck(level: number, net: number, secs: number) {
    const w = this.game.world!, e = this.enemy;
    const near = e && angle(e.p, this.pos) * RADIUS < 12 ? e : null;
    const why = `no progress: ${net.toFixed(1)} tiles in ${secs} s`;
    this.path = []; this.aim = null; this.stalls = 0;
    // The long route's waypoint is what the party has been walking to: when it is the thing the party
    // goes back and forth over, re-planning the same way from the same waypoint changes nothing, so a
    // stuck party drops it and has it worked out afresh (the chart planner asks for it again if needed).
    if (this.longOn) { this.longRoute?.cancel(); this.longOn = false; this.wantLong = -1; this.decide('escalate', 'dropped the long route (it is worked out afresh)'); }
    if (level === 1) {
      this.decide('escalate', `${why}; 1: replan${near?.berth ? `, new step-round for ${near.name}` : ''}`);
      if (near?.berth) { near.berth = undefined; near.berthDone = false; }
      return;
    }
    if (level === 2) {
      if (near && this.passingUp(near)) {
        near.berth = undefined; near.berthDone = false;
        near.berthSide = (near.berthSide ? -near.berthSide : 1) as 1 | -1;
        near.berthWide = (near.berthWide ?? 0) + 3;
        this.decide('escalate', `${why}; 2: wider step-round of ${near.name} on the ${near.berthSide > 0 ? 'right' : 'left'}`);
      } else {
        this.detourSide = -(this.detourSide || 1); this.detourSince = this.clock;
        this.decide('escalate', `${why}; 2: drop the side trip, detour the other way (${this.detourSide})`);
      }
      this.wander = null;
      if (this.treasure && !this.treasure.tapped) this.leaveTreasure(20);
      return;
    }
    if (level === 3 && near && this.passingUp(near)) {
      const safe = !this.healGoal && near.pick?.choice === 'ignore' && !badlyHurt(this.game);
      if (safe) {
        near.pick = { choice: 'fight', why: 'needed' };
        near.chase = undefined;
        this.decide('escalate', `${why}; 3: fight ${near.name} (it is in the way)`);
      } else {
        near.left = true; near.berthDone = true; near.berth = undefined;
        this.decide('escalate', `${why}; 3: walk on through ${near.name} (${this.healGoal ? 'healing trip' : near.pick?.choice ?? 'avoid'})`);
        this.dropFoe('stuck in the way');
      }
      return;
    }
    // 3 with no group in the way, and on: drop every side goal and re-aim at the destination.
    this.wander = null; this.campDetour = null; this.seekTarget = null;
    if (this.treasure) this.leaveTreasure(30);
    if (near) { near.left = true; this.dropFoe('stuck'); }
    this.endDetour();
    if (this.hold) {
      // Holding a steered heading: a replan and the other side were tried (levels 1-2) and the party
      // still gets nowhere: no way on that way (a bay, a valley closed by cliffs). Say so and let go,
      // rather than stand there for the rest of the hold.
      const dir = holdView(this.hold, this.pos, this.planet.spawn).dir;
      this.decide('escalate', `${why}; ${level}: no way on ${dir}, let go of the held heading`);
      this.endHold(`no way on ${dir}`);
      this.signals.toast({ title: `No way on ${dir}`, detail: 'The party found no way through, and explores on its own again.' });
      return;
    }
    // Older skips may already have stranded a party on a switchback.
    if (level === 4 && w.dest && !this.boat) {
      const land = mountainLanding(this.game.seed, w);
      if (land && land !== w.p && this.mayHop(w.p, land)) {
        this.relocate(land, bearingTo(land, w.dest.p), true);
        this.stuckRef = this.stuckLong = this.stuckPrev = null;
        this.stuckLevel = 0;
        this.decide('escalate', 'Resumed the journey on open ground off the mountain');
        return;
      }
    }
    const d = w.dest;
    const to = d && Array.isArray(d.p) ? d.p : this.healGoal?.p;
    if (to) { this.pole = norm(cross(this.pos, bearingTo(this.pos, to))); w.pole = this.pole; }
    else { this.pole = norm(cross(this.pos, turn(this.pos, w.f, Math.PI / 2))); w.pole = this.pole; }
    this.decide('escalate', `${why}; ${level}: drop side goals, head ${to ? `straight for ${d?.name ?? this.healGoal?.name}` : 'off at a right angle'}`);
    if (level >= SHOVE_LEVEL) this.startShove();
    if (level >= 6) this.stuckLevel = 3;
  }

  /**
   * Todd 2026-12-16: "just spinning around in a circle"; "if we can detect a cycle or two then we just
   * point them in a direction for a few seconds". Every re-plan above has been tried and the party still
   * gets nowhere: pick a heading, sideways to the way it wants to go first, one it can walk nearly straight
   * along (reachable), and walk to a point SHOVE_TILES out on it for up to SHOVE_SECS, ignoring every goal.
   */
  private startShove() {
    const d = this.game.world!.dest, to = d && Array.isArray(d.p) ? d.p : this.healGoal?.p;
    const base = to ? bearingTo(this.pos, to) : this.game.world!.f;
    const turns = [90, -90, 135, -135, 45, -45, 180, 0];
    const k0 = this.shoves++;
    let pick: V3 | null = null, deg = 0;
    for (let k = 0; k < turns.length && !pick; k++) {
      const a = turns[(k0 + k) % turns.length], q = walk(this.pos, turn(this.pos, base, a * Math.PI / 180), SHOVE_TILES).p;
      if (this.reachable(q, 1.5)) { pick = q; deg = a; }
    }
    if (!pick) { deg = turns[k0 % turns.length]; pick = walk(this.pos, turn(this.pos, base, deg * Math.PI / 180), SHOVE_TILES).p; }
    this.shove = { q: pick, until: this.clock + SHOVE_SECS };
    this.path = []; this.aim = null;
    this.decide('escalate', `still circling: walk ${deg} deg off the way on for ${SHOVE_SECS} s (shove ${this.shoves})`);
  }

  /** Walking (not paused, fighting or resting) for a while, yet barely moved: pressed against something. */
  private stalled() {
    if (this.clock < this.stallAt) return false;
    const was = this.stallPos, walked = this.stallWalk;
    this.stallPos = this.pos; this.stallAt = this.clock + 1.5; this.stallWalk = 0;
    if (!was || walked < 1.2 || angle(was, this.pos) * RADIUS > SPEED * walked * 0.25) { this.stalls = 0; return false; }
    const flip = ++this.stalls >= 2;
    if (flip) { this.detourSide = -(this.detourSide || 1); this.detourSince = this.clock; this.stalls = 0; }
    this.decide('stall', `walked ${walked.toFixed(1)} s, moved ${(angle(was, this.pos) * RADIUS).toFixed(2)} tiles: replan${flip ? `, detour side now ${this.detourSide}` : ''}`);
    return true;
  }

  private plan(pc: { x: number; y: number }, tc: { x: number; y: number }, target: V3, why: Purpose) {
    const chart = this.walkChart;
    const clampC = (v: number) => Math.max(1, Math.min(PLAN_WIN - 2, Math.floor(v)));
    const start = { x: clampC(pc.x), y: clampC(pc.y) };
    // One flood of the chart (~9k cells, a few ms), at most every 2-3 s and only when the way is blocked.
    const d = this.game.world!.dest;
    const final = why === 'goal' || why === 'wander' || (why === 'dest' && !!d && Array.isArray(d.p) && angle(d.p, target) * RADIUS < 1);
    const r = planRoute(this.waterNow().walk, PLAN_WIN, start, tc, this.detourSide, final, PLAN_WIN * PLAN_WIN, undefined, WALK_COST, chart.path, { alt: chart.alt, per: 4 });
    this.path = r.cells.map(c => chart.fromChart(c.x + 0.5, c.y + 0.5));
    this.pathTarget = target;
    this.pathAt = this.clock;
    this.pathFor = why === 'dest' || why === 'free' || why === 'route' ? 'course' : 'side';
    const left = angle(this.pos, target) * RADIUS;
    if (why === 'wander' || why === 'goal' || why === 'route') {
      // Side trips leave the detour alone; a wander point with no way to it is dropped.
      this.decideNote('plan', 'plan', `${why}: route ${r.kind}`);
      if (r.kind === 'nearest' && why === 'wander') { this.wander = null; this.decide('plan', 'no way to the wander point: dropped'); }
      if (r.kind === 'nearest' && why === 'goal') this.unreachableGoal(target);
      return;
    }
    // Bent: the route takes far more steps than the straight line to its end (it goes round something).
    const a = r.cells[0], b = r.cells[r.cells.length - 1];
    const bent = r.kind !== 'nearest' && !!a && r.cells.length - 1 > 1.3 * Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) + 4;
    const was = this.detourSide || this.bent;
    this.bent = bent;
    // Up into a range toward a point off the chart: whether that climb leads anywhere is past what the
    // chart shows (Todd 2026-12-12: up the mountainside, no way on, back down). Ask the long route,
    // which checks the whole crossing tile by tile, before the party commits to the climb.
    // Likewise an exit round something off the chart: the sooner the long route takes over, the less
    // the chart's guess is walked (and walked back). ('nearest' the chart settles itself: no way there.)
    if (r.kind === 'exit' || (r.kind !== 'goal' && this.climbs(r.cells))) this.wantLong = this.clock + 20;
    if (r.kind === 'exit' && Math.abs(r.turn) > 0.3 && !this.detourSide) this.detourSide = Math.sign(r.turn);
    else if (r.kind === 'goal' || (r.kind === 'exit' && Math.abs(r.turn) <= 0.3 && !bent)) this.detourSide = 0;
    this.decideNote('plan', 'plan', `${why}: route ${r.kind}, detour side ${this.detourSide}${bent ? ', bent' : ''}`);
    if (this.detourSide || this.bent) {
      if (!was) { this.detourSince = this.clock; this.detourBest = left; this.detourFlips = 0; }
      if (left < this.detourBest - 8) { this.detourBest = left; this.detourSince = this.clock; }
      else if (this.clock - this.detourSince > DETOUR_PATIENCE) this.detourStuck(why);
    } else if (r.kind !== 'nearest') {
      this.detourBest = Infinity;
    } else {
      this.detourSide = 0;
      // No way to it: go as close as possible, then let it go (and say so for a Walk there).
      const end = this.path[this.path.length - 1];
      if (final && why === 'dest' && end && angle(end, this.pos) * RADIUS < 3) this.noWay();
    }
  }

  /** Tiles within which a site's chest is spotted (heroes with the chest perk look further afield). */
  private siteSpot() { return SITE_SPOT * (1 + 0.15 * perk(this.game, 2)); }

  /** Leave the chest the party was after (out of reach, walked away): its site is not picked again for a while. */
  private leaveTreasure(delay: number) {
    const s = this.treasure?.site;
    if (s) this.skipSites.set(s.id, this.clock + 300);
    this.treasure = null; this.nextChest = this.clock + delay;
  }

  /**
   * The nearest unopened site chest in sight (chestSites.ts): beside a place on the walking chart, or a stash
   * by its prop. Not one well behind the party (no turning round for a chest), not one it cannot walk to.
   */
  private findSiteChest(): { p: V3; tier: number; site: ChestSite } | null {
    const g = this.game, w = g.world, now = Date.now(), r = this.siteSpot();
    this.stashes = stashesNear(g.seed, this.pos, 64);
    if (!w) return null;
    for (const [id, t] of this.skipSites) if (t <= this.clock) this.skipSites.delete(id);
    const cands: { s: ChestSite; d: number }[] = [];
    const consider = (s: ChestSite) => {
      if (this.skipSites.has(s.id) || siteEmpty(w, s.id, now)) return;
      const d = angle(s.spots[0], this.pos) * RADIUS;
      if (d > r) return;
      // Only ahead, in a cone round the way the party is going: never a turn round or a sharp swerve for a chest.
      const l = this.local(s.spots[0]);
      if (l.fwd < 3 || Math.abs(l.side) > l.fwd * 1.2 + 3) return;
      cands.push({ s, d });
    };
    for (const s of this.stashes) consider(s);
    for (const q of this.walkChart.pois) { const s = siteOfPoi(g.seed, q); if (s) consider(s); }
    cands.sort((a, b) => a.d - b.d);
    for (const { s } of cands.slice(0, 4)) {
      // A crate by a wreck or sea marvel may float; every other chest stands on dry, open ground.
      const wet = s.kind === 'poi' && (s.poiKind === 'wreck' || s.poiKind === 'marvel');
      // The spot on the party's side of the place first: in view, not hidden behind it.
      const near = [...s.spots].sort((a, b) => angle(a, this.pos) - angle(b, this.pos));
      const p = near.find(q => !this.chart.blocked(q) && (wet || !this.chart.water(q)) && !openChestNear(g, q) && this.reachable(q));
      if (p) return { p, tier: lootTier(g.level, hash(g.seed, g.chests, 9)), site: s };
      this.skipSites.set(s.id, this.clock + 30);   // no way to it from here: look again in a while
    }
    return null;
  }

  /**
   * A chest or a group the walk cannot reach (up on a ledge, past a wall of rock between switchback
   * tiers): let it go at once and for a while, instead of walking up and down below it (Todd
   * 2026-12-12: "Rock Golem x2" and a chest on a band partway up a cliff).
   */
  private unreachableGoal(target: V3) {
    const t = this.treasure, e = this.enemy;
    if (t && angle(t.p, target) * RADIUS < 1.5) {
      this.decide('plan', 'no way up to the chest: left it');
      this.leaveTreasure(30);
      if (this.seekTarget === target) this.seekTarget = null;
    } else if (e && angle(e.p, target) * RADIUS < 3) {
      this.decide('plan', `no way to ${e.name}: passed up`);
      e.left = true; e.berthDone = true;
      if (e.pick?.choice === 'fight') e.pick = { choice: 'ignore', why: 'trivial' };
      this.dropFoe('out of reach');
      if (this.seekTarget === target) this.seekTarget = null;
    }
  }

  /** Walking-chart flood from where the party stands (path.ts flood: blocked tiles and climb costs), at most twice a second. */
  private reachFl: Flood | null = null;
  private reachAt = -1;
  private reachKey: V3 | null = null;
  /**
   * The party can walk to q without a long way round: q is on the walking chart and the walk there
   * (routing as the autopilot does) is at most `slack` times the straight distance, plus a few tiles.
   */
  private reachable(q: V3, slack = 2.5) {
    const chart = this.walkChart, pc = chart.toChart(this.pos), qc = chart.toChart(q);
    if (!pc || !qc) return false;
    const qx = Math.floor(qc.x), qy = Math.floor(qc.y);
    if (qx < 0 || qy < 0 || qx >= PLAN_WIN || qy >= PLAN_WIN) return false;
    if (!this.reachFl || this.clock - this.reachAt > 0.5 || this.reachKey !== chart.anchor) {
      const c = (v: number) => Math.max(0, Math.min(PLAN_WIN - 1, Math.floor(v)));
      this.reachFl = flood(this.waterNow().walk, PLAN_WIN, { x: c(pc.x), y: c(pc.y) }, PLAN_WIN * PLAN_WIN, undefined, WALK_COST, chart.path, { alt: chart.alt, per: 4 });
      this.reachAt = this.clock; this.reachKey = chart.anchor;
    }
    const d = this.reachFl.dist[qy * PLAN_WIN + qx];
    return d < Infinity && d <= slack * angle(q, this.pos) * RADIUS + 6;
  }

  /** Tiles q stands above the party (walking chart altitudes; 0 off the chart). */
  private climbTo(q: V3) {
    const chart = this.walkChart, a = chart.toChart(this.pos), b = chart.toChart(q);
    if (!a || !b) return 0;
    const k = (c: { x: number; y: number }) => { const x = Math.floor(c.x), y = Math.floor(c.y); return x < 0 || y < 0 || x >= PLAN_WIN || y >= PLAN_WIN ? -1 : y * PLAN_WIN + x; };
    const i = k(a), j = k(b);
    return i < 0 || j < 0 ? 0 : (chart.alt[j] - chart.alt[i]) / 4;
  }

  /** The chart route (cells of the walking chart) climbs well above where it starts: into a range. */
  private climbs(cells: { x: number; y: number }[]) {
    const alt = this.walkChart.alt, a0 = cells.length ? alt[cells[0].y * PLAN_WIN + cells[0].x] : 0;
    for (const c of cells) if (alt[c.y * PLAN_WIN + c.x] - a0 > CLIMB_LONG * 4) return true;
    return false;
  }

  /** The long route the party is following right now (route.ts), read-only for the Map's route overlay (maproute.ts). */
  get routeAhead(): { goal: V3; path: readonly V3[]; done: boolean } | null {
    const L = this.longRoute;
    return this.longOn && L && L.state === 'ready' && L.goal && L.path.length > 1 ? { goal: L.goal, path: L.path, done: L.plan?.kind === 'goal' } : null;
  }

  /** Drop every detour (a drag took over, the goal changed, or the party got where it was going). */
  private endDetour() {
    this.wantLong = -1;
    this.detourSide = 0; this.bent = false; this.detourBest = Infinity; this.detourFlips = 0;
    this.longRoute?.cancel(); this.longOn = false; this.nextLeg?.cancel(); this.longAgain = 0;
  }

  /**
   * The long route (route.ts): asked for when the chart planner starts a detour for the course, built
   * ~2 ms a frame, then followed waypoint by waypoint until near its end (or until the goal moves, the
   * party strays from it, or it stops getting closer).
   */
  private updateLong() {
    if (this.over) { this.stepOver(); return; }
    const w = this.game.world!, d = w.dest, p = this.pos;
    // Holding a steered heading: the long route goes the held way (to a tapped place, or along the circle).
    // (A trip that flies walks to the parked airship first: that walk's goal is the ship, not d.)
    const goal = this.hold ? this.hold.to ?? null : d && Array.isArray(d.p) ? this.shipGoal(d as { id: string; p: V3 }) ?? this.seaGoal(d as { id: string; p: V3 }) ?? d.p : null;
    const L = this.longRoute ??= new LongRoute(this.game.seed);
    if (L.state !== 'idle') {
      const changed = goal ? angle(L.goal!, goal) * RADIUS > 20 : angle(L.goal!, this.intendedPoint(300)) * RADIUS > 200;
      if (changed) { L.cancel(); this.longOn = false; this.nextLeg?.cancel(); this.longAgain = 0; }
    }
    if (L.state === 'building' && this.longAgain && this.clock < this.longWait) this.pauseUntil = Math.max(this.pauseUntil, this.clock + 0.25);
    if (L.state === 'building' && L.step(LONG_MS)) {
      // The party walked on while the plan was worked out: plan from where it is now. (It used to be sent back to the
      // start, or, 40 tiles off, the plan was dropped and begun again, over and over: round and round, Todd 2026-12-22.)
      // It waits the moment that takes (3 s at most). Steered by the player, or planned again
      // already, it joins a route that starts within 40 tiles rather than stop once more.
      if (L.startedFrom(p) > (this.hold || this.longAgain ? 40 : 6) && this.longAgain++ < 4 && L.restart(p)) { this.longWait = this.clock + 3; return; }
      this.longAgain = 0; this.nextLeg?.cancel();
      this.longOn = true; this.longBest = Infinity; this.longSince = this.clock;
      // Turning back onto a route just worked out is not being stuck: it used to count as no progress, which
      // dropped the route, and the party walked the wrong way again, over and over (Todd 2026-12-20).
      this.stuckRef = { p, t: this.clock }; this.stuckWalk = 0;
      if (this.refuseOver(L)) return;
      this.decide('long', `long route ${L.landing ? 'to where the rock is climbed over' : L.plan?.kind}, ${L.fine ? 'checked tile by tile' : 'coarse'}, ${L.remaining(p).toFixed(0)} tiles`);
      this.noteDeadEnd(L);
    }
    if (this.longOn) {
      const left = L.remaining(p);
      if (L.offRoute(p) > 40) { this.decide('long', 'off the long route: plan it again from here'); if (!L.restart(p)) L.request(p, L.goal!, this.detourSide, false, this.avoidFor(L.goal!), this.routeWater(L.goal!), this.climbOver(L.goal!)); this.longOn = false; return; }
      if (left < this.longBest - 8) { this.longBest = left; this.longSince = this.clock; }
      // The way on lies past what one plan sees: work out the next leg, from this one's end, on the way there.
      if (L.fine && L.plan?.kind === 'exit' && goal && !this.hold) {
        const N = this.nextLeg ??= L.another();
        if (N.state === 'idle') N.request(L.path[L.path.length - 1], goal, this.detourSide, true, this.avoidFor(goal), this.routeWater(goal), this.climbOver(goal));
        const ready = N.step(LONG_MS);
        if (left < 24 && (ready || left < 3)) {
          this.longRoute = N; this.nextLeg = L; L.cancel();
          this.longOn = ready; this.longBest = Infinity; this.longSince = this.clock;
          if (ready && this.refuseOver(N)) return;
          if (ready) { this.decide('long', `next leg: long route ${N.plan?.kind}, ${N.remaining(p).toFixed(0)} tiles`); this.noteDeadEnd(N); }
          return;
        }
        if (left < 24 && this.clock - this.longSince <= 60) return;
      }
      if (L.landing && d) {
        // No nearer for a while (a town, a long fight, a snag): plan again from here. Only at the rock is it climbed.
        if (left > 3) {
          if (this.clock - this.longSince > 60) { this.longOn = false; if (!L.restart(p)) L.cancel(); this.wantLong = this.clock + 20; }
          return;
        }
        if (!this.walkFree(true) || this.hold) return;
        if (!this.mayHelp(d.id)) { this.noClimb = this.climbKey(); this.endDetour(); this.noWay(); return; }
        this.hopTo(L.landing, d.name, 'no way on foot', true);
        return;
      }
      if (left < 24 || this.clock - this.longSince > DETOUR_PATIENCE) {
        // Near the end: the chart planner takes it from here (a goal with no way to it says so).
        // [mountains-wide] Only a goal inside the grid and well beyond the chart from the plan's end: the
        // coarse cells sample one tile in 36, so a goal a few cells past a 'nearest' end (its own cell
        // sampled on rock) is the chart planner's to settle, which says so itself if there is no way.
        const end = L.path[L.path.length - 1];
        const enclosed = L.plan?.kind === 'nearest' && !!goal && !this.hold && L.inGrid(goal) && (!end || angle(end, goal) * RADIUS > PLAN_WIN / 2 - 8);
        this.endDetour();
        if (enclosed) this.noWay();
      }
      return;
    }
    if (L.state === 'idle' && (this.detourSide || this.bent || this.clock < this.wantLong) && this.pathFor === 'course') { const to = goal ?? this.intendedPoint(300); L.request(p, to, this.detourSide, !!goal, this.avoidFor(to), this.routeWater(to), this.climbOver(to)); }
    else if (L.state === 'idle' && goal && !this.hold && this.clock >= this.reliefFree) {
      // [mountains-wide] The way on climbs a range: plan the long route now, round it unless the pass is quicker.
      const climbs = this.reliefAhead(goal);
      this.reliefFree = this.clock + (climbs ? RELIEF_EVERY : 5);
      if (climbs) {
        L.request(p, goal, 0, true, this.avoidFor(goal), this.routeWater(goal), this.climbOver(goal));
        this.decide('long', 'the way on climbs a range: plan the long route (round it unless the pass is quicker)');
      }
    }
  }

  /**
   * Todd 2026-12-17: "walking in circles around the same spot again". The long route only sees 480 tiles
   * round the party. From A its best way on was an exit at B; at B the way on was shut and its best plan
   * led back to A, whose plan led to B again: laps of ~200 tiles, ~100 s each, walking all the time (the
   * stuck detector saw progress). A route that takes the party more than halfway back to where the last
   * one started, a good way off, means the last one's end is a dead end: later routes to the same goal
   * keep off it (DEAD_END_SECS). The way back itself is never taken for a dead end in turn.
   */
  private noteDeadEnd(L: LongRoute) {
    const prev = this.lastLong, end = L.path[L.path.length - 1], from = L.path[0];
    if (!end || !from) return;
    // The last third of the way (sampled every ~20 tiles): the stretch into a dead end, should it be one.
    const tail: V3[] = [];
    for (let i = L.path.length - 1, last: V3 | null = null; i >= L.path.length * 2 / 3; i--) {
      if (!last || angle(last, L.path[i]) * RADIUS >= 20) { last = L.path[i]; tail.push(last); }
    }
    this.lastLong = { from, tail, t: this.clock };
    const now = Date.now();
    this.deadEnds = this.deadEnds.filter(x => x.until > now);
    if (!prev || prev.back || L.plan?.kind === 'goal' || !L.goal || this.clock - prev.t > DEAD_END_LAP) return;
    const came = angle(prev.from, from) * RADIUS;
    if (came < 80 || angle(end, prev.from) * RADIUS > came / 2) return;
    this.lastLong.back = true;
    // The stretch the last route took into it, and where the party turned back (no way on from here).
    for (const q of [...prev.tail, from]) this.deadEnds.push({ goal: L.goal, p: q, until: now + DEAD_END_SECS * 1000 });
    while (this.deadEnds.length > 48) this.deadEnds.shift();
    this.decide('long', `the way back leads where the last route started: its end is a dead end, kept off from now on (${this.deadEnds.length})`);
  }
  /** Water on the long route: deep water is a wall without its boat, but the open sea is none on the way to another landmass (seaInWay takes over at the shore). */
  private routeWater(goal: V3): RouteWater {
    const seed = this.game.seed;
    return { v: this.game.world!.vehicles, sea: this.afloatOk || !seaGridReady(seed) || landOf(seed, this.pos) !== landOf(seed, goal) };
  }
  /** The rock on the way to a real destination may be climbed over (LongRoute request's `over`), unless that was refused (mayHop). */
  private climbOver(goal: V3) {
    const d = this.game.world!.dest;
    return !!d && Array.isArray(d.p) && !this.hold && !d.id.startsWith('explore') && d.id !== EXPLORE_GO && this.noClimb !== this.climbKey() && angle(d.p, goal) * RADIUS < 1;
  }
  private noClimb = '';
  /** (With another boat it may be another matter.) */
  private climbKey() { const w = this.game.world!, v = w.vehicles; return `${w.dest?.id}:${v?.canoe ?? 0}${v?.ship ?? 0}`; }
  /** Dead ends on the way to `goal` (noteDeadEnd). */
  private avoidFor(goal: V3) {
    const now = Date.now();
    return this.deadEnds.filter(x => x.until > now && angle(x.goal, goal) * RADIUS < 40).map(x => x.p);
  }

  /**
   * [mountains-wide] Whether the straight way to `goal` (as far as the long route reaches) goes up and
   * down more than RELIEF_MIN tiles: then the long route, which costs the climbing (path.ts slopeCost),
   * plans the way, and the Map shows it (Todd 2026-12-12: "is our fastest path really going to be to go
   * up and down that mountain two times instead of just walking around it?").
   */
  private reliefAhead(goal: V3) {
    const p = this.pos, d = Math.min(angle(p, goal) * RADIUS, RELIEF_REACH);
    if (d < 30) return false;
    const f = tangent(p, [goal[0] - p[0], goal[1] - p[1], goal[2] - p[2]]), seed = this.game.seed;
    let relief = 0, last = NaN;
    for (let t = 0; t <= d; t += 4) {
      const q = tileOf(walk(p, f, t).p), a = broadAltitudeAt(seed, q.face, q.i, q.j);
      if (last === last) relief += Math.abs(a - last);
      last = a;
    }
    return relief > RELIEF_MIN;
  }

  /** [mountains-wide] The way the walk is planned to take, from the party on (the long route ahead), or null when it walks straight on: the Map's dotted line and the ETA. */
  wayAhead(): V3[] | null {
    const v = this.game.world!.voyage;
    if (v) return [this.pos, ...v.route];   // [ports] under sail: the voyage's course to its harbour
    if (this.hold) return null;   // the long route serves the steered heading, not the destination: drawn on to it, the line looped back
    const L = this.longRoute;
    return this.longOn && L && L.path.length ? [this.pos, ...L.ahead(this.pos)] : null;
  }

  /** A detour that has got no closer for a long while: try the other way once, then give up on it. */
  private detourStuck(why: Purpose) {
    this.detourSince = this.clock;
    if (this.detourFlips++ < 1) { this.detourSide = -(this.detourSide || 1); this.decide('detour', `no closer for ${DETOUR_PATIENCE} s: try the other side (${this.detourSide})`); return; }
    this.decide('detour', `no closer either way: give up the detour (${why})`);
    this.detourSide = 0; this.bent = false; this.detourBest = Infinity; this.detourFlips = 0;
    if (why === 'dest') this.noWay();
    else { this.pole = norm(cross(this.pos, this.game.world!.f)); this.game.world!.pole = this.pole; }
  }

  /** The Walk there goal cannot be reached on foot from here: stop at the nearest point and say so (once). */
  /** The 3D sculpture of a chunk landmark (landmark3d.ts) or a sea landmark (sea3d.ts), if it has one. */
  private sculpture(q: { kind: string; id: string }): Structure | null {
    return q.kind === 'landmark' || SEA_KINDS.has(q.kind) ? peekStructure(this.game.seed, q.id) ?? null : null;
  }
  /** How far a sculpture's solid foot reaches from its spot (tiles); an isle's stands to one side of it. */
  private footOf(q: { kind: string; id: string }) { return q.kind === 'island' ? 0 : isCaveId(q.id) ? caveById(this.game.seed, q.id)?.R ?? 0 : this.sculpture(q)?.R ?? 0; }
  /** A place that has a sea sculpture (laid out already or not). */
  private hasSeaArt(q: { kind: string; name: string; region: number }) { return SEA_KINDS.has(q.kind) && !!seaKey(q, !!this.planet.regions[q.region]?.sea); }
  /** Procedural look of a chunk landmark (t396u); other places keep their fixed sprites. */
  private lmSpec(q: { kind: string; id: string; name: string; region: number }): LandmarkSpec | undefined {
    return q.kind === 'landmark' ? specOfPoi(this.game.seed, q) : undefined;
  }

  /** Step the landmark arrival moment: the party holds still while it plays; a fight ends it. */
  private updateArrival(dt: number) {
    const a = this.arrival;
    if (!a) return;
    // Carried off (fast travel, a flight, a warp): nothing left to look at here.
    if (a.shot && (this.travel || this.flight || angle(this.arrivalSite!.from, this.pos) * RADIUS > 3)) { this.endArrival(); return; }
    if (this.battle || this.vscene) { a.skip(FIGHT_SECS); this.pauseUntil = Math.min(this.pauseUntil, this.clock + a.left); }
    const t = a.t;
    a.step(dt);
    // Nothing new shows up while they look: the longer stop must not cost a fight.
    if (!this.enemy) this.nextEnemy = Math.max(this.nextEnemy, this.clock + 2);
    if (a.shot && !a.leaving && t < CHEER_AT && a.t >= CHEER_AT) this.victoryT = Math.max(this.victoryT, CHEER_SECS);
    if (a.done) this.endArrival();
  }

  /** Over, or cut short: the party's stop ends with it. */
  private endArrival() {
    if (this.arrival && this.arrivedAt?.id === this.arrival.id) this.nextReveal = this.clock;   // a landmark to go into: now
    this.pauseUntil = Math.min(this.pauseUntil, this.clock); this.arrival = null; this.arrivalSite = null; this.shotBox = [];
  }

  /** Begin the arrival moment at landmark q: plan the camera's look round it and the heroes' spots before it. */
  private startArrival(q: ChartPoi, reward: string) {
    const spec = specOfPoi(this.game.seed, q), s = this.sculpture(q), pos = this.pos;
    const size = s ? sizeOf(s) : spriteSize(spec.h * PLACE_PX * ARRIVAL_SCALE), ring = ringOf(size);
    const alt = s ? s.alt0 : Math.max(0, this.chart.altAt(q.p));
    // Which way the party stands from it; the camera looks at the landmark from behind the party.
    // (From the chase view, not one turned by looking around: that swings back as the moment begins.)
    const base = this.camUp ?? this.heading;
    const from = angle(q.p, pos) * RADIUS, side = from > 0.3 ? bearingTo(q.p, pos) : tangent(q.p, [-base[0], -base[1], -base[2]]);
    let shot: Shot | null = null;
    if (!this.peacefulView && !this.flight) {
      const toIt = from > 0.3 ? bearingTo(pos, q.p) : base, turnTo = wrapRad(this.relToView(pos, toIt) + this.look.yaw);
      // As low as the hills in front allow, and round it only where they leave it (and the party) in view.
      const clearAt = (cam: Cam, a: number) => {
        if (!partyInView(cam, ring, a)) return false;
        const f = turn(q.p, side, a);
        for (let d = cam.dp * 0.25; d < cam.dp; d += 1.5) if (hides(cam, size, d, this.chart.altAt(walk(q.p, f, cam.dp + ring - d).p) - alt)) return false;
        return true;
      };
      let best = 0;
      for (const pitch of PITCHES) {
        const cam = shotCam(size, pitch), [lo, hi] = clearSweep(a => clearAt(cam, a));
        if (hi - lo <= best + 0.05) continue;
        best = hi - lo;
        shot = { size, cam, turn: turnTo, first: turnTo < 0 ? lo : hi, second: turnTo < 0 ? hi : lo, from };
      }
      // Hemmed in on this side however high the camera: from the highest, all the way round.
      shot ??= { size, cam: shotCam(size, PITCHES[PITCHES.length - 1]), turn: turnTo, first: -ORBIT, second: ORBIT, from };
    }
    const gap = shot ? spotGap(shot.cam) : 1.8;
    const clear = (p: V3) => !this.chart.partyBlocked(p) && !this.chart.water(p) && Math.abs(this.chart.altAt(p) - this.chart.altAt(pos)) < 2;
    const spots = this.boat ? [null, null, null, null] : spotAngles(gap, ring).map(a => {
      for (const more of [0, 0.8, 1.6]) for (const da of [0, 0.12, -0.12]) {
        const p = walk(q.p, turn(q.p, side, a + da), ring + more).p;
        if (clear(p)) return p;
      }
      return null;
    });
    this.arrival = new Arrival(q.id, spec, reward, shot);
    this.arrivalSite = { p: q.p, alt, from: pos, spots };
    this.arrivalFace = [this.partyFace, this.partyFace, this.partyFace, this.partyFace];
    this.pauseUntil = Math.max(this.pauseUntil, this.clock + this.arrival.left);
  }

  /** The arrival's view this frame: the ground point it is centred on and the way it looks, from the chase view `up`. */
  private arrivalView(pose: ShotPose, up: V3): { p: V3; up: V3 } {
    const at = this.arrivalSite!, a = this.arrival!.shot!;
    if (a.from <= 0.3) { const f = turn(this.pos, up, pose.yaw); return { p: walk(at.p, f, -pose.dist).p, up: f }; }
    const p = walk(at.p, turn(at.p, bearingTo(at.p, at.from), pose.round), pose.dist).p;
    return { p, up: turn(p, tangent(p, up), pose.yaw) };
  }

  /**
   * [npc-talk] Someone not yet talked to within NPC_DETOUR tiles, for the autopilot to walk over to.
   * One it has spent NPC_GIVE_UP s walking to without getting there (across a river, up a cliff) is left be
   * this session. Not while a monster is close or after the party (foeBusy: it deals with that first), and
   * never turning back for someone already walked past (only folk within NPC_CONE of ahead, or the one it
   * is going to). [talk-zoom] Everyone counts now, farmers and a town's gossips too (they were tap-only, and
   * a monster anywhere within 24 tiles used to call off every talk: most folk were walked straight past).
   */
  private npcGoal() {
    if (this.foeBusy) { this.npcChase = null; return null; }   // never off to chat with a monster about
    // [talk-zoom] Someone within NPC_BESIDE (watching the party, after a fight or another talk) is near enough to step back to.
    const ahead = (f: Folk) => { const l = this.local(f.p); return Math.abs(Math.atan2(l.side, l.fwd)) <= NPC_CONE || Math.hypot(l.side, l.fwd) <= NPC_BESIDE; };
    const n = npcDetour(this.game, this.folk.folk.values(), this.pos, f => this.npcUnreachable.has(f.id) || (f.id !== this.npcChase?.id && !ahead(f)));
    if (!n) { this.npcChase = null; return null; }
    if (this.npcChase?.id !== n.id) this.npcWalkAt = this.clock;
    this.npcChase = { id: n.id };
    const t = (this.npcTried.get(n.id) ?? 0) + Math.min(0.5, Math.max(0, this.clock - this.npcWalkAt));
    this.npcWalkAt = this.clock;
    this.npcTried.set(n.id, t);
    if (t > NPC_GIVE_UP) { this.npcUnreachable.add(n.id); this.npcChase = null; this.decide('npc', `could not reach ${n.name}: left be`); return null; }
    return n;
  }

  /**
   * [talk-zoom] A monster that calls off a talk: one the player tapped, one chasing the party, one it means
   * to fight within FOE_CLOSE tiles, or any right at hand. A passive group it passes up is no reason not to talk.
   */
  private get foeBusy() {
    const e = this.enemy;
    if (!e || e.left || e.swat) return false;
    const d = angle(e.p, this.pos) * RADIUS;
    return !!e.tapped || !!e.chase || d < FOE_CLOSE / 3 || (d < FOE_CLOSE && this.worthFighting(e));
  }

  /** [npc-talk] Start the talk scene on reaching someone new; step it; end it (the walk goes on). */
  private updateChat(dt: number) {
    const c = this.chat;
    if (c) {
      if (this.battle || this.travel || !this.folk.get(c.id)) c.skip();
      c.step(dt);
      const n = this.folk.get(c.id);
      if (n) { n.to = null; n.pause = Math.max(n.pause, 1); }   // they stand and talk
      if (this.talk && this.talker === c.id) this.talk.t = Math.max(this.talk.t, Math.min(0.4, c.left));
      // A logged line stays up TALK_LINGER more seconds (updateRoad ends it and flies it to the log).
      if (c.done) { this.chat = null; if (this.talker === c.id && !this.talk?.logged) { this.talk = null; this.talker = null; } }
      return;
    }
    if (this.flight || this.battle || this.travel || this.opening || this.arrival || this.foeBusy || this.clock < this.manualUntil || this.hold) return;
    for (const n of this.folk.folk.values()) {
      if (angle(n.p, this.pos) * RADIUS > TALK_REACH || talkedTo(this.game, n.id)) continue;
      this.talkToNpc(n);
      const s = this.chat = new TalkScene(n.id);
      if (this.talk) this.talk.t = s.left + (this.talk.logged ? TALK_LINGER : 0);
      this.pauseUntil = Math.max(this.pauseUntil, this.clock + s.left);
      this.npcChase = null;
      return;
    }
  }

  /** [npc-talk] A tap during the talk scene skips to its ease-out. */
  private skipChat() {
    const c = this.chat;
    if (!c || c.left <= TALK_OUT) return false;
    c.skip();
    this.pauseUntil = Math.min(this.pauseUntil, this.clock + c.left);
    return true;
  }

  /** A tap during the arrival moment skips to its end. */
  private skipArrival() {
    const a = this.arrival;
    if (!a) return false;
    if (a.leaving) return !!a.shot;   // easing out already: after a shot the view is still turning back, so the tap was meant for it
    a.skip();
    this.pauseUntil = Math.min(this.pauseUntil, this.clock + a.left);
    return true;
  }

  /** Decision log (decide-log.ts): where the party stands, as cube-face tile coordinates. */
  dlog: DecideLog = decideLog;
  private dlogAt(p: V3 = this.pos): string {
    const f = faceOf(p), c = faceCoords(p, f);
    return `f${f}:${c.a.toFixed(1)},${c.b.toFixed(1)}`;
  }
  /** Log a decision (counted, not repeated, when it is the same as the last one). */
  private decide(kind: string, msg: string) { this.dlog.add(kind, msg, this.dlogAt()); }
  /** Log a re-evaluated state only when it changes (`key`: which state). */
  private decideNote(key: string, kind: string, msg: string) { this.dlog.note(key, kind, msg, this.dlogAt()); }

  /** `sea`: it is the sea that stops the party, no rock to climb over. */
  private noWay(sea = false) {
    if (this.over) return;   // being helped over already
    this.decide('noway', `no way on foot to ${this.game.world!.dest?.name ?? 'the goal'}: stop as close as possible`);
    const w = this.game.world!, d = w.dest;
    this.path = []; this.detourSide = 0; this.bent = false;
    this.longRoute?.cancel(); this.longOn = false; this.nextLeg?.cancel(); this.longAgain = 0;
    if (!d) return;
    // Exploring: a waypoint with no way to it is simply skipped (the picker remembers it).
    if ((d.id.startsWith('explore') || d.id === EXPLORE_GO) && w.explore) {
      if (d.id !== 'explore:rest') this.exploreNext();
      else w.dest = { id: 'explore:rest', name: d.name, p: this.pos };   // no way to the heart: rest right here
      return;
    }
    // Near enough (NEAR_GOAL): as close as the ground allows is there; a place to go into is gone into.
    if (angle(d.p, this.pos) * RADIUS <= LAST_STRETCH && this.enterDest(d.id)) return;
    // Rock all round it: the party climbs over (deep water it has no boat for still stops it: mayHop).
    if (!sea && this.helpOver(d, d.p, `no way on foot to ${d.name}`, true)) return;
    if (this.noWayFor !== d.id) {
      this.noWayFor = d.id;
      this.signals.toast({ title: 'No way through', detail: `Mountains wall off ${d.name}. ${d.back ? `The party goes on: ${queued(d)[0]}.` : 'The party stopped as close as it could get.'}`, tap: true });
    }
    this.clearDestination();
    dropDest(w, d);
    if (this.bias === d.p) this.bias = null;
  }

  /** Resolve places the party is standing at (design §2.7). */
  /** A monster is on screen (or nearly): don't step into a place yet, it would vanish. */
  private get foeNear() { return !!this.enemy && angle(this.enemy.p, this.pos) * RADIUS < 24; }
  /**
   * A monster that should be dealt with before stepping into a place (entering would make it vanish).
   * A group the party passes up (too weak, ignored, left behind) never gets fought, so it must not
   * keep the party out of a castle, town, port or dungeon (Todd 2026-12-12: they cannot get into the castle).
   */
  /** A monster holds the party out of place `id`: any near one on a pass-by, only a fight-worthy one when the party was sent there. */
  private foeHolds(id: string) { return this.seeking(id) ? this.foeBlocksEntry : this.foeNear; }
  private get foeBlocksEntry() {
    const e = this.enemy;
    if (!e || e.left || !this.worthFighting(e)) return false;
    return angle(e.p, this.pos) * RADIUS < 24;
  }

  /** The place the party was sent to (Walk there / a quest step) and has just arrived at: it is walked into, not just passed. */
  private arrivedAt: { id: string; until: number; reach?: number } | null = null;
  private seeking(id: string) {
    return this.game.world!.dest?.id === id || (this.arrivedAt?.id === id && this.clock < this.arrivedAt.until);
  }

  /** A Star Shard already picked up: gone from the world (not drawn, not tapped, not sought). */
  private shardTaken(q: { kind: string; id: string }) { return q.kind === 'shard' && (this.explorer.known(q.id) || !!this.explorer.found[q.id]); }

  // ---- landmarks with an inside (landmark-interior.ts) ---------------------------------------

  /** The inside of an unclaimed landmark (or natural cave), or null: remembered, a look costs a spec. */
  private hallAt(q: { id: string; kind: string; name: string; region: number }): Hall | null {
    if (q.kind !== 'landmark' && !isCaveId(q.id)) return null;
    let h = this.hallMemo.get(q.id);
    if (h === undefined) {
      h = hallFor(this.game.seed, q);
      if (this.hallMemo.size > 128) this.hallMemo.clear();
      this.hallMemo.set(q.id, h);
    }
    return h;
  }
  private hallMemo = new Map<string, Hall | null>();
  /** Natural caves (formations.ts) on the party's chunk and the ones round it. */
  private cavesNear() {
    const { face, i, j } = tileOf(this.pos), cx = Math.floor(i / CHUNK), cy = Math.floor(j / CHUNK), key = `${face}:${cx}:${cy}`;
    if (this.caves.key !== key) {
      const list = [];
      for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) { const c = caveOfChunk(this.game.seed, face, x, y); if (c) list.push(c); }
      this.caves = { key, list };
    }
    return this.caves.list;
  }
  private caves: { key: string; list: NonNullable<ReturnType<typeof caveOfChunk>>[] } = { key: '', list: [] };
  /** Walked out of lately with its aim not reached (Leave): not gone into again on its own for HALL_AGAIN, unless the party is sent there. */
  private hallLeft(id: string) {
    const at = this.explorer.found[id];
    return at !== undefined && Date.now() - at < HALL_AGAIN && !this.seeking(id) && !this.hallClaimed(id) && this.poiHall(id);
  }
  /** Claimed: in the journal, or (its oldest lines are dropped in a long game) its arrival marked as seen. */
  private hallClaimed(id: string) { return this.explorer.known(id) || arrivalSeen(this.game, id); }
  private poiHall(id: string) { const q = this.walkChart.pois.find(x => x.id === id) ?? this.cavesNear().find(x => x.id === id); return !!q && (CLAIM_INSIDE.has(q.kind) || !!this.hallAt(q)); }

  /**
   * At the door of a landmark with an inside, not claimed yet: the party goes in (what it does in there claims
   * it). Not from the air or the deck of a ship, and not with a fight coming: that is fought first, and the
   * party keeps the place in mind for DEST_GRACE s so it does not walk on past it.
   */
  private enterHall(q: PoiRef): boolean {
    if (this.inside || this.flight || this.aboard || this.shipAfloat || this.travel || this.defeat || this.vscene || this.opening || this.hallLeft(q.id)) return false;
    if (this.battle || this.resting || this.foeHolds(q.id)) {
      if (!this.arrivedAt || this.clock >= this.arrivedAt.until) this.arrivedAt = { id: q.id, until: this.clock + DEST_GRACE };
      return false;
    }
    return this.enterInterior(q);
  }

  /**
   * First time at the foot of a landmark with an inside: its arrival moment plays out here, before the party
   * goes in (Todd 2026-12-27). True while there is still something to look at; the party goes in once it is over.
   * Not marked as seen (that counts as claimed: hallClaimed) until the landmark is claimed.
   */
  private hallArrival(q: PoiRef): boolean {
    if (this.arrival) return true;
    if (q.kind !== 'landmark' || this.hallShown.has(q.id)) return false;
    this.hallShown.add(q.id);
    const poi = this.walkChart.pois.find(x => x.id === q.id) ?? this.chart.pois.find(x => x.id === q.id);
    if (!poi) return false;
    this.startArrival(poi, '');
    if (!this.arrival) return false;
    this.arrivedAt = { id: q.id, until: this.clock + (this.arrival as Arrival).left + DEST_GRACE };
    this.signals.sound('region');
    return true;
  }
  private readonly hallShown = new Set<string>();

  /** A visit the app was closed on (suspend, a reload): straight back in, or forgotten once claimed or far behind. */
  private hallAgain() {
    if (!this.inside) this.tellHall();
    const w = this.game.world!, h = w.hall;
    if (!h) return;
    if (h.due) {
      // Finished while the app was away (offline.ts): paid now, once.
      const hall = hallFor(this.game.seed, h);
      w.hall = undefined;
      if (!hall) return;
      const b = this.payHall(h, hall.aim);   // (toast only: no reveal for what happened off screen)
      this.signals.toast({ ...this.hallNews(h.name, claimedText(hall.aim), b), tone: 'region' });
      this.signals.save();
      return;
    }
    if (this.hallClaimed(h.id) || !Array.isArray(h.p) || angle(h.p, this.pos) * RADIUS > HALL_NEAR || !hallFor(this.game.seed, h)) { w.hall = undefined; return; }
    this.hallShown.add(h.id);   // looked at before it was gone into
    this.enterHall(h);
  }

  /**
   * The aim is reached: the landmark is the party's. It goes into the journal and pays its discovery, as a
   * landmark without an inside does at its foot; its arrival moment has played before the party went in.
   */
  private claimHall(s: Inside) {
    const hall = s.hall;
    if (!hall || hall.done) return;
    hall.done = true;
    const g = this.game, q = s.poi, now = Date.now();
    this.explorer.record({ id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p, at: now }); this.explorer.mark(q.id, now);
    this.events.emit('landmark_reached', { id: q.id, kind: 'landmark', name: q.name, regionId: q.region });
    markArrival(g, q.id);
    const aim = s.plan.hall!.aim;
    if (aim === 'map') this.readMap();   // (read by now, unless the visit ran out of time)
    const b = this.payHall(q, aim);
    g.world!.hallTold = this.hallNews(q.name, `${THEMES[s.plan.theme].label} ·`, b);   // saved: the app may go before the way out
    // The bar holds about 25 characters: gold that doesn't fit is told by the toast on the way out.
    const said = claimedText(aim), more = `${said} +${format(b.gd)} G`;
    s.note = { text: aim !== 'chest' && b.gd && more.length <= 25 ? more : said, t: 5 };
    if (aim === 'chest') {
      // The chest shows what was in it (Todd 2026-12-28); tier 1, as the map draws it. (Not counted in g.chests:
      // the first of those always holds gear, openChest.)
      tele.chest(g, 'gold', b.gd, 'dungeon');   // [analytics]
      this.reveal({ tier: 1, chestTier: 1, reward: { kind: 'gold', text: `+${format(b.gd)} gold` }, to: 'gold', p: null }, b.gd);
    }
    this.signals.sound('victory');
    this.signals.save();
  }

  /**
   * What claiming pays. A natural cave is a discovery like any cave; a landmark pays what it always has; a chest a
   * little gold. Where the land is outgrown (no XP) the others pay that gold too, faded: no claim is empty (Todd 2026-12-28).
   */
  private payHall(q: { kind: string }, aim: Aim) {
    const minutes = this.findShare(q.kind === 'landmark' ? XP_MINUTES.first : XP_MINUTES.discover);
    const none = aim !== 'chest' && !xpMinutesHere(this.game, minutes);
    return this.payFind(minutes, aim === 'chest' || none ? HALL_GOLD_SECS : 0, none);
  }

  /** A claimed landmark's toast: what was found there and what it paid. */
  private hallNews(name: string, lead: string, { xp, gd }: { xp: number; gd: number }) {
    const gold = `+${format(gd)} gold`;
    const paid = !gd ? xpFloatText(this.game, xp, format) : xp > 0 ? `${xpFloatText(this.game, xp, format)}, ${gold}` : gold;
    return { title: `Discovered ${name}`, detail: `${lead} First discovery · ${paid}` };
  }

  /** Shows the toast a claim still owes (claimHall), once. */
  private tellHall() {
    const w = this.game.world!, t = w.hallTold;
    if (t === undefined) return;
    delete w.hallTold;
    if (typeof t?.title === 'string' && typeof t.detail === 'string') this.signals.toast({ title: t.title, detail: t.detail, tone: 'region' });
    this.signals.save();
  }

  /** The map being read (area-map.ts): its places are looked up while the party walks to it. */
  private area: { q: { id: string; name: string; region: number; p: V3 }; scan: AreaScan; next: number } | null = null;
  private unfoldMap(q: { id: string; name: string; region: number; p: V3 }) {
    if (this.area?.q.id === q.id) return;
    this.area = { q, scan: new AreaScan(this.game.seed, q.p), next: 0 };
  }
  /** A place of the map every few frames, so no frame waits for all of them. */
  private readAhead() {
    const s = this.inside, w = this.game.world!, live = !!s?.hall && !s.hall.done && s.plan.hall?.aim === 'map';
    // Maps read while away wait in the save until they are done, so closing the app again loses none.
    const due = live ? undefined : w.mapsDue?.[0];
    if (live) this.unfoldMap(s!.poi); else if (due) this.unfoldMap(due);
    const a = this.area;
    if (!a || this.clock < a.next) return;
    a.next = this.clock + 0.12;
    if (!a.scan.done) a.scan.step();
    else if (due) {
      w.mapsDue!.shift();
      if (!w.mapsDue!.length) delete w.mapsDue;
      this.readMap(true);
      this.signals.save();
    }
  }
  /**
   * The map is read: every place on it is known by name and on the Map (Todd 2026-12-29), and a toast says which.
   * Returns what the party says about it, or null when it names nothing new.
   */
  private readMap(away = false): string | null {
    const a = this.area;
    this.area = null;
    if (!a) return null;
    const g = this.game, w = g.world!, { q, scan } = a, ex = this.explorer;
    const near = addMapped(w, scan.finish().filter(x => x.id !== q.id && !this.hallClaimed(x.id)));
    const far = farPlaces(g.seed, q.p).filter(x => x.id !== q.id && ex.addRumour(x.id));
    for (const x of far) this.events.emit('place_rumoured', { id: x.id, name: x.name, kind: x.kind });
    if (!near.length && !far.length) return null;
    const land = this.planet.regions[q.region]?.name ?? 'these lands', names = far.map(x => x.name);
    const here = near.length ? `${near.length} ${near.length === 1 ? 'place' : 'places'} close by` : '';
    const line = `A map of ${land}! It names ${[here, nameList(names, 2)].filter(Boolean).join(', and further out ')}.`;
    const log = w.rumours ??= [];
    log.push({ text: `It names ${[here, nameList(names, names.length)].filter(Boolean).join(', and further out ')}.`, who: `a map found in ${q.name}`, place: q.name, at: Date.now() });
    if (log.length > 12) log.splice(0, log.length - 12);
    this.signals.toast({ title: away ? `Found while away: a map of ${land}` : `A map of ${land}`, detail: `${nameList([...names.slice(0, 2), ...near.map(x => x.name), ...names.slice(2)], 4)} · named on the Map`, tone: 'region' });
    this.signals.save();
    return line;
  }

  /** At a stop inside a landmark: a look round a room, or what claims the place. */
  private hallStop(s: Inside, stop: Stop) {
    const g = this.game, hf = s.map.hall!, aim = s.plan.hall!.aim, prog = this.progress(), h = hash(g.seed, hashId(s.plan.id), 77);
    if (stop.kind === 'look') {
      const bit = 1 << (stop.room ?? 0);
      if (!((prog.hr ?? 0) & bit)) { prog.hr = (prog.hr ?? 0) | bit; this.signals.sound('select'); }
      s.wait = 1.1;
      if (aim === 'rooms' && hf.rooms.every((_, i) => (prog.hr ?? 0) & (1 << i))) { this.claimHall(s); s.wait = 1.8; }
      return;
    }
    if (aim === 'chest') {
      s.wait = 1.8;
      if (s.hall!.done) return;   // (the reveal makes the lid's sound)
    } else {
      // The map names all the land around (readMap). One with nothing new on it, and whoever lives here, still
      // give word of a place further out, as a shrine's keeper does.
      const npc = s.map.npcs[0], from = s.poi.p, map = aim === 'map';
      if (map && !s.hall!.done) this.unfoldMap(s.poi);
      const read = map && !s.hall!.done ? this.readMap() : null;
      const [q] = s.hall!.done || read ? [] : this.revealRumours(from, 1, map ? `a map found in ${s.plan.name}` : npc.name);
      const word = q ? `${q.name} lies ${compass(bearingBetween(from, q.p, this.planet.spawn))}, ${farWords(daysFor(angle(from, q.p) * RADIUS))}.` : '';
      const line = read ?? (map ? (word ? `A map! Most of it the party knows, but ${word}` : 'A map: roads the party has already walked.') : `${hallKeeperLine(h)}${word ? ` ${word}` : ''}`);
      s.wait = 4;
      s.bubble = { at: hf.aim!, lines: wrap(line, 27, 6), t: s.wait };
      if (!map) { this.events.emit('npc_met', { castleId: s.plan.id, role: npc.role, name: npc.name }); this.heard(npc.name, npc.role, [line]); }
    }
    this.claimHall(s);
  }

  /**
   * The party did what claims a castle, dungeon, cave, tower, ruins, volcano, wonder or wreck: an audience, a
   * chest, the stairs down, a boss. It goes into the journal and pays its discovery, as it once did at the door.
   */
  private claimInside() {
    const s = this.inside;
    if (!s?.unclaimed) return;
    s.unclaimed = false;
    const q = s.poi;
    if (!this.explorer.record({ id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p, at: Date.now() })) return;
    this.payClaim(q);
    this.signals.save();
  }

  /** What claiming one of them pays, and says. (A ruined castle pays by its chests and boss only, as it always has.) */
  private payClaim(q: { kind: string; name: string; region: number }) {
    const g = this.game, castle = q.kind === 'castle' ? castleOf(g.seed, q.region) : null;
    let detail = 'Ruined castle · on the Map now';
    if (!castle) detail = `${World.KIND_LABEL[q.kind] ?? 'A place'} · discovery · ${xpFloatText(g, this.payFind(this.findShare(XP_MINUTES.discover)).xp, format)}`;
    else if (!castle.ruined) {
      const b = this.payFind(this.findShare(XP_MINUTES.first), 90);
      detail = `Castle · ${xpFloatText(g, b.xp, format)}, +${format(b.gd)} gold · fast travel unlocked`;
    }
    this.signals.sound('region');
    this.signals.toast({ title: `Discovered ${q.name}`, detail, tone: 'region' });
  }

  /** A visit cut short by the app going away, nothing claimed: it does not count as one, and the party goes back in. */
  private claimAgain(id: string) {
    delete this.explorer.found[id];
    this.arrivedAt = { id, until: this.clock + DEST_GRACE };
  }

  private checkPlaces() {
    // Passing over a place in the airship is not being there: places are found on foot or by ship (Todd 2026-12-27).
    if (this.flight) return;
    const now = Date.now();
    this.hallAgain();
    if (this.inside) return;
    for (const q of [...this.walkChart.pois, ...this.cavesNear()]) {
      if (this.shardTaken(q)) continue;
      const l = this.local(q.p);
      // A 3D landmark is reached at its foot, not at its middle (where its trunk or tower stands).
      const foot = this.footOf(q);
      // Just arrived where it was sent but held off by a fight there: anywhere in the town's own
      // ground (checkRegion's 7 tiles) still walks it in once the way is clear (within DEST_GRACE).
      const reach = this.arrivedAt?.id === q.id && this.clock < this.arrivedAt.until ? Math.max(ARRIVED_REACH, this.arrivedAt.reach ?? 0) : this.seeking(q.id) ? DEST_REACH
        // The ship passes wrecks and marvels at a distance: they are found from alongside.
        : this.shipAfloat && SEA_FINDS.has(q.kind) ? HULL + Math.max(0, SEA_PLACE_R - foot) + 1.2 : q.kind === 'shard' ? SHARD_REACH : PLACE_REACH;
      if (Math.hypot(l.side, l.fwd) > reach + foot) continue;
      // (A landmark to go into may have to wait at the door, for a foe to be fought or because it was left early:
      // the party is never held there for it.)
      if (this.hallAt(q) || !('cx' in q)) { if (!this.hallClaimed(q.id) && this.enterHall(q)) return; continue; }
      // (Nor is it at a castle's or dungeon's gate: those stay unrecorded until claimed inside.)
      if (!this.explorer.known(q.id) && !CLAIM_INSIDE.has(q.kind)) this.pauseUntil = this.clock + 1.2;
      this.discover(q, now);
    }
  }

  private static readonly KIND_LABEL: Record<string, string> = {
    wreck: 'Shipwreck', dungeon: 'Dungeon', wonder: 'Wonder', cave: 'Cave', tower: 'Tower', volcano: 'Volcano', ruins: 'Ruins',
  };

  /**
   * XP in minutes of the current idle rate (XP_MINUTES); gold in seconds of the live chest rate.
   * First visits and discoveries go through findShare (finds close together pay less).
   */
  private findShare(minutes: number) {
    const k = clamp((this.clock - this.lastFind) / (XP_MINUTES.findGap * 60), XP_MINUTES.findFloor, 1);
    this.lastFind = this.clock;
    return minutes * k;
  }
  /**
   * XP fades with the lands' level gap (xpMinutesHere), first finds too (Todd 2026-12-15: "if it's so easy
   * for you to survive because you're so much more powerful than the monsters, then you shouldn't really
   * get that much experience points for finding the landmarks"). `again`: a repeat visit (resting,
   * praying) and an outgrown landmark's inside (payHall) pay their gold faded too.
   */
  private payFind(minutes: number, goldSec = 0, again = false) {
    const g = this.game, xp = xpMinutesHere(g, minutes), gd = goldSec ? Math.ceil(rates(g).gold * goldSec * (again ? landGoldShare(g) : 1)) : 0;
    earnXp(g, xp, 'discovery'); if (gd) earnGold(g, gd, 'discovery');
    // Inside a landmark there is no label over the party: the chest's reveal, the bar and the toast on the way out say it.
    if (this.inside?.hall) return { xp, gd };
    this.rewardFloats.push({ text: xpFloatText(g, xp, format), color: xp > 0 ? '#9ff0c8' : '#b8b8c8', age: 0, x: 0, y: 0 });
    if (gd) this.rewardFloats.push({ text: `+${format(gd)} G`, color: '#ffd76a', age: -0.15, x: 0, y: 9 });
    return { xp, gd };
  }

  private discover(q: ChartPoi, now: number) {
    const g = this.game, ex = this.explorer;
    if (this.hallAt(q)) { if (!this.hallClaimed(q.id)) this.enterHall(q); return; }
    const last = ex.found[q.id] ?? 0;
    const isNew = !ex.known(q.id);
    const entry = { id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p, at: now };
    const dest = g.world!.dest;
    if (dest?.id === q.id && isUnknownName(dest.name)) dest.name = q.name;   // headed here before its name was known
    const find = (minutes: number) => this.findShare(minutes), burst = (minutes: number, goldSec = 0, again = false) => this.payFind(minutes, goldSec, again);
    switch (q.kind) {
      case 'town':
      case 'port': {
        if ((this.arrived.get(q.id) ?? -1e9) < this.clock - 60) {
          this.arrived.set(q.id, this.clock);
          this.events.emit(q.kind === 'port' ? 'port_arrived' : 'town_arrived', { id: q.id, name: q.name, regionId: q.region, first: isNew, fastTravel: false });
        }
        // Peaceful visit (design §2.11): every few minutes of travel, sooner in safe lands; not the same town twice in 10 min.
        const gap = this.placeLevel <= this.power - 1 ? TOWN_GAP_SAFE : TOWN_GAP;
        // t381u: an armory town is always visited when the party has not been in yet, or when its stock
        // holds something better the party can afford now (with a note as it walks up).
        const arm = armoryAt(g.seed, q.id), ast = armoryState(g);
        const calls = !!arm && (arm.tier > ast.visited || armoryStock(g, arm.tier).some(x => x.price <= g.gold));
        // 2026-12-11: a party that needs the church or the inn always goes in.
        const care = !!needsCare(g) || this.healGoal?.id === q.id;
        // Holding a steered heading the party walks on through (unless it badly needs the church or inn).
        const visit = (calls || care || this.clock - this.lastTownVisit >= gap && now - (g.world!.interiors?.[q.id]?.at ?? 0) >= 10 * 60_000 || this.seeking(q.id)) && !this.battle && !this.foeHolds(q.id) && (!this.hold || care);
        if (visit && arm && arm.tier <= ast.visited && !this.hold) this.signals.toast({ title: `Better gear at ${q.name}`, detail: `The armory sells Tier ${arm.tier} gear you can afford. The party drops in.`, tone: 'loot' });
        if (now - last >= 30 * 60_000) {
          ex.record(entry); ex.mark(q.id, now);
          const b = burst(isNew ? find(XP_MINUTES.first) : XP_MINUTES.rest, 90, !isNew);
          this.signals.sound('chest');
          this.namedPlace = q.id;
          // A revisit is routine (Todd: no repeat system popups): the +XP / +G floats say it; only a discovery gets words.
          if (isNew) this.signals.toast({ title: `Discovered ${q.name}`, detail: `${q.kind === 'port' ? 'Port' : 'Town'} · ${xpFloatText(g, b.xp, format)}, +${format(b.gd)} gold${isNew ? ' · fast travel unlocked' : ''}`, tone: 'region' });
        } else if (isNew) ex.record(entry);
        if (visit) { this.lastTownVisit = this.clock; this.enterInterior(q); }
        this.namedPlace = '';
        break;
      }
      case 'landmark': case 'island': case 'marvel': {
        if (!isNew) return;
        ex.record(entry); ex.mark(q.id, now);
        this.events.emit('landmark_reached', { id: q.id, kind: q.kind, name: q.name, regionId: q.region });
        // First visit to a landmark on foot: the arrival moment (t400u) shows its name and lore instead of a toast.
        const moment = q.kind === 'landmark' && !this.flight && !this.battle && !this.foeNear && !arrivalSeen(g, q.id);
        const b = burst(find(XP_MINUTES.first));
        if (moment) {
          markArrival(g, q.id);
          this.startArrival(q, `First discovery · ${xpFloatText(g, b.xp, format)}`);
        }
        // A landmark's chest (if it has one) stands beside it: chestSites.ts, picked up by the chest scan.
        this.signals.sound('region');
        if (!moment) this.signals.toast({ title: `Discovered ${q.name}`, detail: `${q.kind === 'island' ? 'Island' : q.kind === 'marvel' ? 'Sea marvel' : 'Landmark'} · first discovery · ${xpFloatText(g, b.xp, format)}`, tone: 'region' });
        break;
      }
      case 'shard': {
        if (!isNew) return;
        ex.record(entry); ex.mark(q.id, now);
        const got = ex.addShard();
        this.events.emit('shard_found', { id: q.id, name: q.name, counted: got, total: ex.shards });
        this.signals.sound('loot');
        this.signals.toast({ title: q.name, detail: got ? `Permanent +1% XP and gold (${ex.shards}/${SHARD_CAP})` : `All ${SHARD_CAP} shards already shine for you.`, tone: 'loot' });
        break;
      }
      case 'camp': {
        // Castle camps (camps.ts): reaching one makes it a checkpoint; resting there heals the party fully.
        const st = unlockCamp(g.seed, g.world!, q.id), fresh = now - last >= 30 * 60_000;
        if (!st.fresh && !fresh) {
          // Known from now on: an unrecorded place under the party pauses it every check (checkPlaces), and a
          // party carried here after a wipe (marked, never recorded) stood frozen at the fire for good.
          ex.record(entry);
          // Rested here lately: a castle camp still raises and heals a party that needs it (its save point).
          g.world!.lastCamp = q.id;
          if (!this.battle && (needsCare(g) || koCount(g))) {
            const back = restoreParty(g, { revive: true, hp: WIPE_HP });
            this.jobs.load(g); this.healGoal = null;
            this.signals.sound('heal');
            if (back.length) this.signals.toast({ title: `Revived at ${q.name}`, detail: back.map(i => heroNames[i]).join(', ') + ' back on their feet.', tone: 'level' });
          }
          // A rest at the camp's fire (GB-137) until the party is well again.
          if (!this.battle && livingHp(g) < REST_UNTIL && !this.resting) this.resting = true;
          return;
        }
        ex.record(entry); ex.mark(q.id, now);
        g.world!.lastCamp = q.id;
        const raised = restoreParty(g, { revive: true });
        this.jobs.load(g); this.healGoal = null;
        if (raised.length && !st.fresh) this.signals.toast({ title: `Revived at ${q.name}`, detail: raised.map(i => heroNames[i]).join(', ') + ' back on their feet.', tone: 'level' });
        this.resting = false; this.afterWipe = false;
        const c = campById(g.seed, q.id), here = c ? `Lv ${c.shown} camp` : 'Camp';
        const back = fallbackCamp(g.seed, g.world!, q.id);
        this.signals.sound(st.fresh ? 'region' : 'heal');
        // A known camp's rest is routine: the heal sound says it, no popup. A new checkpoint is news.
        if (st.fresh) this.signals.toast({ title: `Checkpoint: ${q.name}`, detail: `${here} · fully rested. A wipe nearby brings the party back here${back ? `; a free warp falls back to ${back.name}` : ''}.${st.next ? ` Scouts speak of ${st.next.name} further out.` : ''}`, tone: 'region' });
        break;
      }
      case 'spring': {
        // Fairy springs and oases (springs.ts, 2026-12-11): found like a landmark (then on the Map);
        // a party that needs it is revived and healed, and the spring takes a while to refill.
        const w = g.world!, v = vitalsOf(g);
        if (isNew) { ex.record(entry); ex.mark(q.id, now); burst(find(XP_MINUTES.discover)); this.signals.sound('region'); }
        const needs = koCount(g) > 0 || livingOf(g).some(i => v.hp[i] < 0.9 || v.mp[i] < 0.5);
        if (needs && !springDry(w, q.id, now, SPRING_COOLDOWN)) {
          useSpring(w, q.id, now);
          const raised = restoreParty(g, { revive: true });
          this.jobs.load(g); this.healGoal = null;
          this.signals.sound('heal');
          this.heroFloats.push({ text: 'HP full', color: '#9ff0c8', age: 0, x: 0, y: 0 });
          if (raised.length) this.signals.toast({ title: raised.length === 1 ? `${heroNames[raised[0]]} was revived at the ${q.name}!` : `Revived at the ${q.name}!`, detail: raised.length > 1 ? `${raised.map(i => heroNames[i]).join(', ')} are back on their feet.` : 'The fairies tend the wounded too.', tone: 'level' });
          else if (isNew) this.signals.toast({ title: `Discovered ${q.name}`, detail: 'A spring that revives and heals. On the Map now.', tone: 'region' });
        } else if (isNew) this.signals.toast({ title: `Discovered ${q.name}`, detail: 'A spring that revives and heals. On the Map now.', tone: 'region' });
        break;
      }
      case 'shrine': {
        // Shrines (world rev 7): a rest, a blessing and word of places further out.
        const fresh = now - last >= 30 * 60_000;
        ex.record(entry);
        if (!fresh) return;
        ex.mark(q.id, now);
        restoreParty(g, { revive: false });   // a shrine heals the living; the fallen need a church, spring or Raise
        this.jobs.load(g);
        const b = burst(isNew ? find(XP_MINUTES.discover) : XP_MINUTES.rest, 0, !isNew);
        const heard = this.revealRumours(q.p, 2, `the keeper of ${q.name}`);
        this.signals.sound('region');
        // A routine prayer is told by the healed bars and +XP float; words only for a discovery or news.
        if (isNew || heard.length) this.signals.toast({ title: isNew ? `Discovered ${q.name}` : `Prayed at ${q.name}`, detail: `Shrine · healed · ${xpFloatText(g, b.xp, format)}${heard.length ? ` · heard of ${heard.map(h => h.name).join(', ')}` : ''}`, tone: 'region' });
        break;
      }
      case 'wreck': case 'dungeon': case 'castle': case 'wonder': case 'cave': case 'tower': case 'volcano': case 'ruins': {
        // Castles and dungeons are entered (design §2.10); so are caves, towers, volcanoes and ruins (rev 7).
        const castle = q.kind === 'castle' ? castleOf(g.seed, q.region) : null;
        // Not claimed yet (Todd 2026-12-27): what the party does inside claims it (claimInside). One already
        // cleared, whose line the journal has dropped, is not gone into again: it is noted down here.
        const cleared = !!g.world!.interiors?.[q.id]?.b;
        if (isNew && cleared) { ex.record(entry); this.payClaim(q); }
        // The player sent the party here (not the story's own held walk): in, however lately it left. The Starforge
        // opens again even beaten (Todd 2026-12-28).
        const sent = dest?.id === q.id ? !dest.hold : this.seeking(q.id);
        if (cleared && !(sent && q.id === STARFORGE_ID)) return;
        // Left a moment ago: not straight back in, unless the party is sent there again.
        if (now - last < 10 * 60_000 && !sent && !(isNew && !dest?.hold && !this.hallLeft(q.id))) return;
        // A monster on screen first: going in would make it vanish (it is fought, then the party goes in).
        if (this.foeHolds(q.id) || this.battle) {
          if (isNew && (!this.arrivedAt || this.clock >= this.arrivedAt.until)) this.arrivedAt = { id: q.id, until: this.clock + DEST_GRACE };
          return;
        }
        if (!isNew && castle && !castle.ruined && now - last >= 30 * 60_000) {
          burst(XP_MINUTES.rest, 90, true);
          this.namedPlace = q.id;
        }
        ex.mark(q.id, now);
        this.enterInterior(q);
        break;
      }
      case 'lair': {
        ex.record(entry);
        // lookout.ts: no guardian near the world start, nor as a new party's first fights.
        if (!guardianAllowed(angle(q.p, this.planet.spawn) * RADIUS, g.totalKills)) return;
        if (now - last < 24 * 3600_000 || (this.lairBlock.get(q.id) ?? 0) > this.clock || this.battle) return;
        const reg = this.planet.regions[q.region];
        // [t416u] The area boss is its home's boss species (monsters/species.ts); the secret isle's lair holds the Sovereign.
        const isleBoss = q.id === ISLE_LAIR_ID;
        const sea = reg.sea && !isleBoss;
        const home = isleBoss ? HOME.Isle : sea ? HOME.Sea : familyOf(reg.palette);
        const look = guardianLook(home, q.region, sea)!;
        const bossName = isleBoss ? 'The Mistveil Sovereign' : reg.guardian;
        this.enemy = null;
        const level = Math.max(reg.level, g.level) + 1;
        // [groups] guardians bring escorts in the far lands (none at sea: sea guardians are one huge beast)
        const group = sea ? undefined : this.guardianGroup(look, bossName, home, level, q.region);
        this.startBattle({ p: q.p, look, name: bossName, boss: true, guardian: q.id, level, group });
        const adds = (group?.length ?? 1) - 1;
        this.signals.toast({ title: `${bossName} awakens!`, detail: `An optional guardian${adds ? ` with ${adds === 1 ? 'an escort' : `${adds} escorts`}` : ''}. Win within ${BOSS_ROUNDS} rounds for a great reward.`, tone: 'boss' });
        break;
      }
    }
    this.signals.save();
  }

  /**
   * Afloat or not (water.ts): the party boards the vessel for the deep water under it (the canoe on a
   * lake, the ship on the ocean), wading in from the shore until deep water lies just ahead, and steps
   * off into the shallows on the far side. The wading depth eases with the ground under the party.
   */
  private updateBoat(dt: number) {
    // [ports] The ship is boarded at its harbour only (setSail) and left at the next (dockShip): at sea
    // means aboard it. Without a voyage the open sea is no boat's: the canoe takes lakes as before.
    const aboard = this.aboard, free = this.freeSea, w = this.game.world!;
    const deep = (k: WaterKind) => (k === WaterKind.Lake && this.lakeBoat) || (k === WaterKind.Ocean && (aboard || free));
    const under = this.kindAt(this.pos), a1 = this.kindAt(this.ahead(1.5)), a2 = this.kindAt(this.ahead(2.5));
    const v = this.game.world!.vehicles;
    if (aboard && (!this.boat || this.vessel !== 'ship')) {
      if (!this.boat) this.signals.sound('embark');
      this.boat = true; this.vessel = 'ship';
    } else if (this.boat && this.vessel === 'ship' && !aboard && !free && under === WaterKind.Ocean) {
      // Sailing free and the destination changed out at sea: the ship sails on to a harbour.
      const got = settleShip(this.game.seed, this.pos, true, w.dest && Array.isArray(w.dest.p) ? w.dest.p : undefined);
      if (got && 'voyage' in got) { w.voyage = got.voyage; w.ship = undefined; this.waterKey = ''; }
    } else if (!this.boat && (deep(under) || (this.moving && deep(a1) && deep(a2) && allowed(a1, v, aboard || free) && allowed(a2, v, aboard || free)))) {
      this.boat = true;
      this.vessel = vesselFor(deep(under) ? under : a1) ?? 'ship';
      this.signals.sound('embark');
    } else if (aboard) {
      // Under sail: aboard until the ship docks (dockShip), whatever the water under the hull.
    } else if (this.boat && !deep(under) && !deep(a1) && !deep(a2)) {
      // Sailing free: the ship stays where the party steps ashore.
      if (free && this.vessel === 'ship') { w.ship = { h: 'anchor', p: this.pos }; this.sea = null; }
      this.boat = false;
      this.signals.sound('land');
      if (this.seaTiles >= 1) this.events.emit('ocean_crossed', { distance: Math.round(this.seaTiles) });
      this.seaTiles = 0;
    } else if (this.boat && deep(under) && vesselFor(under) !== this.vessel && this.boatT >= 1) {
      // A lake running out into the sea (or back): the other vessel takes over.
      this.vessel = vesselFor(under)!;
      this.boatT = 0.5;
    }
    if (this.boat && this.clock >= this.nextWave) {
      this.nextWave = this.clock + 3.2 + (hash(this.game.seed, Math.floor(this.clock), 5) % 100) / 40;
      this.signals.sound('wave');
    }
    this.boatT = clamp(this.boatT + (this.boat ? dt : -dt) / 0.6, 0, 1);
    if (this.boat && this.moving && this.vessel === 'ship') this.seaTiles += SPEED * dt;
    const wet = WATER[this.chart.tileAt(this.pos)] === 1 || under === WaterKind.Shallow;
    const want = !this.boat && wet && (under === WaterKind.Shallow || (under === WaterKind.Lake && !this.lakeBoat)) ? this.depthAt(this.pos) : 0;
    this.wade += (want - this.wade) * Math.min(1, dt * 4);
    if (this.boatT > 0) this.deckScene(dt); else this.deck = null;   // ashore: roles are read afresh next voyage
  }

  // ---- water traversal (2026-12-11): water kinds, gating, the airship and the makers -------------

  /** Water kinds and walking tiles of the walking chart (rebuilt with it, or when a vehicle is unlocked). */
  private waterNow(): { map: WaterMap; walk: Uint8Array } {
    const wc = this.walkChart, v = this.game.world!.vehicles;
    const key = `${wc.face}:${wc.ai}:${wc.aj}:${v?.canoe ?? 0}${v?.ship ?? 0}${this.afloatOk ? 1 : 0}`;
    if (key !== this.waterKey || !this.waterMap || !this.walkBuf) {
      const seed = this.game.seed, sea = this.planet.seaLevel, n = PLAN_WIN;
      this.waterMap = classifyWater(wc.tiles, n, i => elevation(seed, wc.fromChart(i % n + 0.5, Math.floor(i / n) + 0.5)) < sea, this.waterMap ?? undefined);
      this.walkBuf = walkTiles(wc.tiles, this.waterMap, v, this.walkBuf ?? undefined, this.afloatOk, wc.alt);
      this.waterKey = key;
    }
    return { map: this.waterMap, walk: this.walkBuf };
  }
  private cellOf(p: V3) {
    const c = this.walkChart.toChart(p);
    if (!c) return -1;
    const x = Math.floor(c.x), y = Math.floor(c.y);
    return x < 0 || y < 0 || x >= PLAN_WIN || y >= PLAN_WIN ? -1 : y * PLAN_WIN + x;
  }
  /** Kind of water at p (WaterKind.Land off the walking chart). */
  kindAt(p: V3): WaterKind {
    const i = this.cellOf(p);
    return i < 0 ? WaterKind.Land : this.waterNow().map.kind[i] as WaterKind;
  }
  private depthAt(p: V3) {
    const i = this.cellOf(p), wc = this.walkChart;
    // A ford in the lava fields is a causeway of cooled basalt (ground3d.ts): nothing to wade in.
    if (i < 0 || (wc.tiles[i] === Tile.Ford && wc.palA[i] === BIOME.Lava)) return 0;
    return this.waterNow().map.depth[i];
  }
  private get lakeBoat() { return has(this.vehicles, 'canoe') || has(this.vehicles, 'ship'); }

  /** Open ocean at p that the party cannot sail across yet. */
  private gated(p: V3) {
    const k = this.kindAt(p);
    return k === WaterKind.Ocean && !allowed(k, this.game.world!.vehicles, this.afloatOk);
  }
  /** [ports] Aboard the ship, at sea (a voyage under way). */
  get aboard() { return !!this.game.world!.voyage; }
  /** [ports] The last resort for this destination (ports.ts SEA_TRIES): the ship shadows the party and takes it across wherever it meets the sea. */
  private get freeSea() { const d = this.game.world!.dest, f = this.sailForce; return !!d && !!f && f.id === d.id && freeSail(f); }
  /** May the party be out on the open sea now: aboard, or sailing free. */
  private get afloatOk() { return this.aboard || this.freeSea; }
  /** Set the first frame from the saved position, before any boarding or wading animation. */
  private restoreTravel() {
    const game = this.game;
    this.flight = null;
    const fl = game.world!.flight;
    if (fl && validVector(fl.to)) {
      const land = validVector(fl.land) ? norm(fl.land!) : undefined, route = Array.isArray(fl.route) ? fl.route.filter(validVector).map(q => norm(q)) : [];
      this.flight = { to: norm(fl.to), name: String(fl.name ?? ''), phase: 1, alt: 1, land, route: land ? (route.length ? route : flightPath(game.seed, this.pos, land)) : [] };
    } else game.world!.flight = undefined;
    if (game.world!.airship && !validVector(game.world!.airship.p)) game.world!.airship = undefined;
    this.syncShip(true);
    const under = this.kindAt(this.pos);
    this.boat = !this.flight && (this.aboard || (under === WaterKind.Lake && this.lakeBoat));
    this.vessel = this.aboard ? 'ship' : vesselFor(under) ?? 'ship';
    this.boatT = this.boat ? 1 : 0;
    this.deck = null;
    this.wade = !this.flight && !this.boat && (under === WaterKind.Shallow || under === WaterKind.Lake) ? this.depthAt(this.pos) : 0;
  }
  /** How the party travels right now. */
  get travelMode(): Mode { return this.flight ? 'air' : this.boat ? this.vessel : this.wade > 0.05 ? 'wade' : 'foot'; }
  get vehicles() { return this.game.world!.vehicles ?? {}; }
  /** Once per stretch of ocean shore, explain how to sail onward. */
  private noteGate(q: V3) {
    if (has(this.game.world!.vehicles, 'ship')) { this.seaInWay(); return; }
    if (this.gateNoted === 'ship') return;
    this.gateNoted = 'ship';
    this.noteBlock('ship', q, 'The open sea', 'The party cannot cross the open sea without a ship.');
  }
  /** At the Molten Sea without the airship (ember-isle.ts): once per stretch of its shore. */
  private noteLava(q: V3) {
    if (this.gateNoted === 'airship') return;
    this.gateNoted = 'airship';
    this.noteBlock('airship', q, 'The Molten Sea', 'A sea of lava rings the Starforge\'s isle. Nothing crosses it but an airship.');
  }
  /**
   * Stopped for want of the ship or the airship (Todd 2026-12-12: "the first time you try to cross the
   * ocean ... a 'get the boat' quest should pop up"): quests/engine.ts issues the vehicle's quest (once)
   * and the one message says why the party stopped and where the vehicle is to be had.
   */
  private noteBlock(id: 'ship' | 'airship', q: V3, title: string, why: string) {
    const e: WorldEvents['vehicle_blocked'] = { id, p: [q[0], q[1], q[2]] };
    this.events.emit('vehicle_blocked', e);
    const vq = vehicleQuest(this.game.seed, id), m = MAKERS[id], town = e.town ?? vq.town.name;
    const who = `${m.npc}, ${m.trade} of ${town}, ${id === 'ship' ? 'builds ships' : 'flies one'}`;
    const tail = e.quest
      ? `${e.fresh ? 'New quest' : 'Quest'}: ${e.quest}. ${who}${e.tracked ? ': the party heads there now.' : '. See Quests.'}`
      : `${who} (main quest ${vq.leg}).`;
    this.signals.toast({ title, detail: `${why} ${tail}`, tone: 'region' });
  }
  /**
   * Twice a second: by the Molten Sea without the airship, heading in, the party is stopped (noteLava);
   * on the isle without it (an old save that walked there before the lava), the sky captain's airship
   * is the party's, so nobody is stranded.
   */
  private checkIsle() {
    const w = this.game.world!, seed = this.game.seed;
    if (this.flight || this.inside || has(w.vehicles, 'airship')) return;
    if (onForgeIsle(seed, w.p)) {
      unlock(w.vehicles ??= { m: 1 }, 'airship');
      w.airship = { p: parkNear(seed, w.p, w.vehicles) ?? w.p };
      this.waterKey = ''; this.gateNoted = '';
      const town = vehicleQuest(seed, 'airship').town.name;
      this.events.emit('vehicle_unlocked', { id: 'airship', town });
      this.signals.toast({ title: 'You got the Airship!', detail: `Stranded on the Starforge's isle, the party is found by ${MAKERS.airship.npc}'s airship. Only an airship crosses ${MOAT_NAME}.`, tone: 'level' });
      this.signals.save();
      return;
    }
    const d = isleDistance(seed, w.p), c = isleCentre(seed);
    if (!c || d > MOAT_OUT + 14 || this.battle) return;
    // Facing in toward the isle (the walk wants to go on across).
    if (dot(w.f, tangent(w.p, [c[0] - w.p[0], c[1] - w.p[1], c[2] - w.p[2]])) > 0.2) this.noteLava(w.p);
  }

  /** Saves from before vehicles: grant only what the save is already past (vehicle-quests.ts). */
  private migrateVehicles() {
    const w = this.game.world!, q = this.game.modules?.quests as { story?: { chapter?: number; done?: boolean } } | undefined;
    const chapter = Number(q?.story?.chapter) || 0, done = q?.story?.done === true;
    w.vehicles = migrateVehicles(this.game.seed, w.vehicles, { chapter, done, pos: this.pos, under: this.kindAt(this.pos) });
    this.waterKey = '';
  }

  // ---- ships and ports (ports.ts, Todd 2026-12-15) ------------------------------------------------

  /**
   * The ship's berth, kept in step with what the party has: none before the ship is given; once given
   * (the shipwright's reveal, or an old save that has it) it docks at the harbour nearest the party on its
   * own landmass; an old save out at sea in the free boat of old sails on to the nearest harbour.
   */
  private syncShip(restoring = false) {
    const w = this.game.world!, seed = this.game.seed;
    if (!has(w.vehicles, 'ship')) { w.ship = undefined; w.voyage = undefined; return; }
    if (w.voyage) return;
    // Older resumes could return the ship to port while leaving the party in open water.
    if (w.ship && validVector(w.ship.p) && (!restoring || this.flight || w.inside || this.kindAt(this.pos) !== WaterKind.Ocean)) return;
    const d = w.dest, got = settleShip(seed, this.pos, this.kindAt(this.pos) === WaterKind.Ocean && !this.flight && !this.inside, d && Array.isArray(d.p) ? d.p : undefined);
    if (!got) return;
    this.sea = null; this.waterKey = '';
    if ('voyage' in got) { w.ship = undefined; w.voyage = got.voyage; this.decide('sea', `an old save at sea: sail on to ${got.voyage.name}`); return; }
    w.ship = got.ship;
    const h = harbourOf(seed, got.ship);
    this.decide('sea', `the ship docks at ${h?.name ?? 'a harbour'}`);
    this.signals.toast({ title: 'The ship is docked', detail: `The party's ship waits at ${h?.name ?? 'the nearest harbour'}. It sails only from where it is docked: across the sea the party walks back to it.`, tone: 'region' });
  }

  /** The harbour the ship is docked at (null: no ship yet, or at sea). */
  private dockedShip(): Harbour | null {
    const w = this.game.world!;
    if (!has(w.vehicles, 'ship') || w.voyage || !w.ship) return null;
    const key = `${w.ship.h}|${w.ship.p.join()}`;
    if (this.berthOf?.key !== key) this.berthOf = { key, h: harbourOf(this.game.seed, w.ship) };
    return this.berthOf.h;
  }
  private berthOf: { key: string; h: Harbour | null } | null = null;

  /**
   * The sea trip to d (ports.ts planSea), planned once per destination, berth and try; null when the
   * party walks. A ship the party cannot walk to (another landmass) is sent round to the harbour it boards at.
   */
  private seaTrip(d: { id: string; p: V3; name?: string }): Extract<SeaPlan, { sail: true }> | null {
    const w = this.game.world!, seed = this.game.seed, ship = this.dockedShip();
    if (!ship || !w.ship || this.freeSea) return null;
    const f = this.sailForce?.id === d.id ? this.sailForce : null;
    const key = () => `${d.id}|${d.p.map(x => x.toFixed(7))}|${w.ship!.h}|${w.ship!.p.map(x => x.toFixed(7))}|${f?.tries ?? 0}`;
    if (this.sea?.key !== key()) {
      const plan = planSea(seed, this.pos, d.p, ship, seaOpts(seed, f, d.p));
      if (plan.sail && plan.moved) {
        w.ship = berth(seed, plan.board);
        const here = plan.board.id === 'anchor';
        this.decide('sea', `the ship lay out of reach at ${ship.name}: it comes ${here ? 'to an anchorage off the party\'s shore' : `round to ${plan.board.name}`}`);
        this.signals.toast(here
          ? { title: 'The ship comes to you', detail: 'No way on foot to the ship: it sails round and anchors off this shore.', tone: 'region' }
          : { title: 'The ship comes round', detail: `The party cannot walk to where the ship lay, so the harbourmaster sends for it: it waits at ${plan.board.name}.`, tone: 'region' });
      }
      this.sea = { key: key(), plan };
      if (plan.sail) {
        heardOfPorts(this.explorer, plan);
        const walkTo = Math.round(angle(this.pos, harbourAt(seed, plan.board).p) * RADIUS);
        this.decide('sea', `to ${d.name ?? d.id} by sea: walk ${walkTo} tiles to the ship at ${plan.board.name}, sail ${Math.round(routeTiles(harbourAt(seed, plan.board).p, plan.route))} tiles to ${plan.land.name}`);
        if (walkTo > 20) this.signals.toast({ title: 'To the ship', detail: `${d.name ?? 'The destination'} lies across the water. The party walks ${walkTo} paces to the ship at ${plan.board.name}, then sails to ${plan.land.name}.`, tone: 'region' });
      } else this.decide('sea', `to ${d.name ?? d.id}: ${plan.why}`);
    }
    const pl = this.sea.plan;
    return pl.sail ? pl : null;
  }
  /** Where the walk to d goes first when the way there is by sea: the ship's harbour, else null. */
  private seaGoal(d: { id: string; p: V3; stop?: unknown }): V3 | null {
    if (this.flight || this.aboard || d.stop) return null;
    const t = this.seaTrip(d);
    return t ? harbourAt(this.game.seed, t.board).p : null;
  }
  /** Near the ship's harbour (within 30 tiles) and no closer for DOCK_STALL s: the ship's boat rows in for the party. */
  private dockNear: { id: string; best: number; t: number } | null = null;
  private dockStalled(id: string, left: number) {
    if (left > 30) { this.dockNear = null; return false; }
    const n = this.dockNear;
    if (!n || n.id !== id || left < n.best - 1 || this.battle || this.chat || this.resting) { this.dockNear = { id, best: Math.min(left, n?.id === id ? n.best : Infinity), t: this.clock }; return false; }
    return this.clock - n.t > DOCK_STALL;
  }

  /** Board at the ship's harbour and set sail (ports.ts voyageOf). */
  private setSail(d: { name: string }, plan: Extract<SeaPlan, { sail: true }>) {
    const w = this.game.world!;
    w.voyage = voyageOf(this.game.seed, plan);
    w.ship = undefined;
    this.sea = null; this.seaHit = null; this.dockNear = null; this.sailHeld = 0; this.seaMark = null; this.pilotRun = null; this.pilotAt = null;
    this.enemy = null; this.treasure = null; this.path = []; this.wander = null; this.endDetour();
    this.resting = false; this.waterKey = '';
    this.boat = true; this.vessel = 'ship'; this.boatT = 0;
    this.signals.sound('embark');
    const sea = Math.round(routeTiles(w.p, w.voyage.route));
    this.decide('sea', `boarded at ${plan.board.name}: sail ${sea} tiles to ${plan.land.name}`);
    this.signals.toast({ title: 'All aboard', detail: `The ship sails from ${plan.board.name} to ${plan.land.name} (about ${sea} paces of sea), on the way to ${d.name}.`, tone: 'region' });
    this.signals.save();
  }

  /** On the ship out at sea: a voyage, or sailing free. */
  private get shipAfloat() { return this.boat && this.vessel === 'ship'; }
  /** The icebergs (formations.ts) on the chart whose edge, loose ice and all, lies within `room` tiles of p. */
  private icebergs(p: V3, room: number) {
    return (this.chart.structs ?? []).flatMap(({ s }) => s.name === 'iceberg' && angle(s.p, p) * RADIUS < s.R + room ? [s] : []);
  }
  /** Room (tiles) the ship leaves round the current foe: the hull and the whole group as drawn. */
  private foeRoom(e: Target) {
    const at = foeBodies(0, 0, 0, 1, 1, 0, e.group ? e.group.map(m => ({ side: m.side, fwd: m.fwd, size: m.look.size, bulk: bulkOf(m.look) })) : [{ side: 0, fwd: 0, size: e.look.size, bulk: bulkOf(e.look) }]);
    return HULL + Math.max(...at.map(q => Math.hypot(q.x, q.y) + q.r));
  }
  /**
   * What the ship goes round (Todd 2026-12-21): the wrecks, marvels, lairs, icebergs and other places near it, and
   * the enemy unless the ship is after it or it has run the ship down. Not the place it was sent to, nor
   * anything lying right on its dock.
   */
  private seaHazards(helm = false): Hazard[] {
    const out: Hazard[] = [], e = this.enemy, w = this.game.world!, dock = w.voyage?.to.p;
    for (const q of this.walkChart.pois) {
      if (SEA_PASS.has(q.kind) || w.dest?.id === q.id || this.seaMark?.id === q.id || angle(q.p, this.pos) * RADIUS > 30) continue;
      out.push({ p: q.p, r: HULL + Math.max(SEA_PLACE_R, this.footOf(q)) });
    }
    for (const s of this.icebergs(this.pos, 30)) out.push({ p: s.p, r: HULL + s.R });
    // At the helm the player may run an enemy down; one already passed by is still sailed round.
    if (e && (e.left || (!helm && this.passingUp(e) && e.chase?.outcome !== 'caught'))) out.push({ p: e.p, r: this.foeRoom(e) });
    return dock ? out.filter(h => angle(h.p, dock) * RADIUS > h.r) : out;
  }
  private dryAt = (q: V3) => !WATER[this.chart.tileAt(q)];

  /** The player turns the ship to heading f; the voyage's own course waits (sail). */
  private steerShip(f: V3) {
    this.seaMark = null;
    this.shipManual = true;
    this.manualUntil = this.clock + IDLE_AUTOPILOT;
    this.steerAt = this.clock;
    this.game.world!.f = f;
  }
  /** A tapped sea landmark: sail alongside it (Todd 2026-12-22), then on with the voyage. False when no water lies by it. */
  private sailTo(id: string, name: string, p: V3): boolean {
    const w = this.game.world!, goal = alongside(this.game.seed, w.p, p);
    if (!goal) return false;
    this.seaMark = { id, name, p, route: [goal, goal], off: angle(goal, p) * RADIUS, left: 30 + 4 * angle(w.p, goal) * RADIUS / (SPEED * SHIP_SPEED) };
    this.shipManual = false; this.manualUntil = 0; this.sailHeld = 0; this.pilotRun = null; this.pilotAt = null;
    this.decide('sea', `tapped ${name}: sail there first`);
    this.signals.toast({ title: `Sailing to ${name}`, detail: `The ship goes alongside, then sails on to ${w.voyage!.name}.` });
    return true;
  }
  /** Done with the tapped landmark: a new course to the harbour is planned from here (sail). */
  private endSeaMark() { this.seaMark = null; this.shipManual = true; this.manualUntil = 0; this.pilotRun = null; this.pilotAt = null; }
  /**
   * Leads the voyage (or the way to a tapped landmark) round the land ahead (pilot.ts), a few milliseconds a frame. False while the ship has
   * to wait for it. Shut in with no way out by water (a lagoon the coarse sea chart takes for open sea),
   * the ship is put on the open water beyond the land: never sailed over it, and a voyage always gets in.
   */
  private pilotSea(): boolean {
    const w = this.game.world!, mark = this.seaMark, v = mark ?? w.voyage!, seed = this.game.seed;
    if (!floats(seed, w.p)) {
      this.pilotRun = null;
      if (atEnds(w.voyage!, w.p)) return true;
      if (refloatVoyage(seed, w)) { this.decide('sea', 'the ship was ashore: back on the water'); this.relocate(w.p, w.f, true); }
      return true;
    }
    if (v.route.length < 2) return true;
    if (this.pilotRun?.route !== v.route) this.pilotRun = null;
    if (!this.pilotRun) {
      if (this.pilotAt && angle(this.pilotAt, w.p) * RADIUS < PILOT_EVERY) return true;
      this.pilotRun = { route: v.route, run: pilotSteps(seed, w.p, v.route.slice()), hold: null };
    }
    const pr = this.pilotRun, until = performance.now() + 4;
    for (;;) {
      const s = pr.run.next();
      if (!s.done) {
        pr.hold = s.value;
        if (performance.now() < until) continue;
        return angle(w.p, pr.hold) * RADIUS > 1;
      }
      this.pilotRun = null;
      this.pilotAt = w.p;
      if (s.value) { v.route = s.value; return true; }
      if (mark) {
        this.endSeaMark();
        this.decide('sea', `no way by water to ${mark.name}`);
        this.signals.toast({ title: `No way to ${mark.name}`, detail: `Land lies in between. The ship sails on to ${w.voyage!.name}.` });
        return false;
      }
      const got = refloat(seed, w.p, v.route, true);
      this.decide('sea', `no way by water past the land ahead: ${got ? `on to open water ${Math.round(got.tiles)} tiles on` : `in to ${v.name}`}`);
      if (got) { v.route = got.route; w.p = got.p; } else { w.p = v.route[v.route.length - 2]; v.route = v.route.slice(-1); }
      this.pilotAt = null;
      this.relocate(w.p, bearingTo(w.p, v.route[0]), true);
      this.signals.toast({ title: 'Through the islands', detail: 'The crew finds a passage, and the ship comes out beyond the land.', tone: 'region' });
      return true;
    }
  }

  /**
   * Under sail: along the voyage's waypoints, led round the land on the way (pilotSea: the chart behind
   * the route is coarse), never over it. At the far harbour the ship docks.
   */
  private sail(dt: number, steer = 0) {
    const w = this.game.world!, v = w.voyage!;
    // A swipe steers the ship like the airship (Todd 2026-12-21): it keeps to open water, and a few
    // seconds after the last swipe the course to the harbour is planned again from where it is.
    // At the dock (still on the shore tile) the ship casts off first.
    if (steer && WATER[this.chart.tileAt(w.p)]) this.steerShip(turn(w.p, w.f, steer * TURN_RATE * dt));
    if (this.shipManual && this.clock < this.manualUntil) {
      if (this.moving || !this.dryAt(w.p)) w.f = this.seaway.course(w.p, w.f, this.seaHazards(true), this.dryAt, dt);
      const step = SPEED * SHIP_SPEED * dt, next = walk(w.p, w.f, step);
      if (WATER[this.chart.tileAt(next.p)]) {   // ponytail: stops at the shore; no sliding along the coast
        w.p = next.p; w.f = next.f;
        this.game.distance += step * 4;
        this.moving = true;
      }
      this.pole = norm(cross(w.p, w.f)); w.pole = this.pole;
      return;
    }
    if (this.shipManual) {
      this.shipManual = false; this.sailHeld = 0; this.pilotAt = null;
      const here = atSea(this.game.seed, w.p) ?? anchorage(this.game.seed, w.p), to = harbourOf(this.game.seed, v.to);
      const route = here && to ? seaRoute(this.game.seed, here, to) : null;
      if (route) {
        // Waypoints are coarse: do not sail back out to one the ship is already past.
        while (route.length > 2 && angle(w.p, route[1]) <= angle(route[0], route[1])) route.shift();
        v.route = route;
      }
      this.decide('sea', `steered at sea: ${route ? `a new course to ${v.name}` : `back to the old course to ${v.name}`}`);
    }
    // After an enemy (tapped, wanted by a quest, or a rare): make for it; the fight starts alongside (explore).
    const prey = this.enemy && !this.enemy.left && !this.passingUp(this.enemy) ? this.enemy.p : null;
    if (prey) { this.pilotRun = null; this.pilotAt = null; } else if (!this.pilotSea()) return;
    const mark = this.seaMark;
    if (mark && !prey) {
      const q = this.walkChart.pois.find(x => x.id === mark.id), reach = Math.max(DEST_REACH + (q ? this.footOf(q) : 0), mark.off + 1.5);
      if (angle(w.p, mark.p) * RADIUS <= reach) {
        this.arrivedAt = { id: mark.id, until: this.clock + DEST_GRACE, reach };   // found, entered or fought there (checkPlaces)
        this.pauseUntil = Math.max(this.pauseUntil, this.clock + 3);
        this.decide('sea', `alongside ${mark.name}`);
        this.endSeaMark();
        return;
      }
      if ((mark.left -= dt) < 0) { this.decide('sea', `never got to ${mark.name}: sail on`); this.endSeaMark(); return; }
    }
    const route = mark?.route ?? v.route;
    while (route.length > 1 && angle(w.p, route[0]) * RADIUS < 2) route.shift();
    // A waypoint in the room of something the ship goes round counts as passed once it is alongside.
    const hazards = this.seaHazards();
    while (route.length > 1 && hazards.some(h => angle(h.p, route[0]) * RADIUS <= h.r && angle(w.p, route[0]) * RADIUS < h.r * 2 + 1)) route.shift();
    const target = prey ?? route[0] ?? v.to.p;
    if (!prey && !mark && route.length <= 1 && angle(w.p, target) * RADIUS < 1) { this.dockShip(); return; }
    const step = SPEED * SHIP_SPEED * dt;
    const f = this.seaway.course(w.p, tangent(w.p, [target[0] - w.p[0], target[1] - w.p[1], target[2] - w.p[2]]), hazards, this.dryAt, dt, angle(w.p, target) * RADIUS);
    let next = walk(w.p, f, Math.min(step, angle(w.p, target) * RADIUS));
    // Keep off the land between the harbours (at either end the ship comes in to the dock).
    const dry = this.dryAt;
    if (!atEnds(v, w.p) && dry(next.p)) {
      this.sailHeld += dt;
      const round = [0.5, -0.5, 1, -1, 1.5, -1.5].map(a => walk(w.p, turn(w.p, f, a), step)).find(n => !dry(n.p));
      if (this.sailHeld > 6) { this.sailHeld = 0; this.pilotAt = null; if (prey) this.enemy = null; }   // look for another way from here
      if (!round) return;
      next = round;
    } else this.sailHeld = Math.max(0, this.sailHeld - dt * 0.25);
    w.p = next.p; w.f = next.f;
    this.game.distance += step * 4;
    this.moving = true;
    this.pole = norm(cross(w.p, w.f)); w.pole = this.pole;
  }
  /** In at the far harbour: the party goes ashore and the ship stays docked there until it walks back to it. */
  private dockShip() {
    this.seaMark = null;
    const w = this.game.world!, v = w.voyage!, d = w.dest;
    w.ship = { ...v.to };
    w.voyage = undefined;
    w.p = v.to.p;
    this.sea = null; this.seaHit = null; this.sailHeld = 0; this.waterKey = ''; this.path = []; this.endDetour();
    const walkIn = d && Array.isArray(d.p) ? Math.round(angle(w.p, d.p) * RADIUS) : 0;
    if (d && this.sailForce?.id === d.id) dockedAt(this.sailForce, walkIn);
    this.decide('sea', `docked at ${v.name}`);
    this.signals.toast({ title: `Docked at ${v.name}`, detail: `The ship ties up here and waits for the party.${walkIn > 8 ? ` On foot to ${d!.name}: ${walkIn} paces.` : ''}`, tone: 'region' });
    this.signals.save();
  }

  /**
   * The open sea stops the walk (noteGate) and the party has a ship. Met for SEA_PATIENCE s without
   * getting SEA_GAIN tiles nearer its goal: the walk cannot get round it, so the party sails. On the way
   * to the ship, the ship comes to an anchorage at the party's shore. On foot to the destination, the
   * first time it sails from harbour to harbour, the second time it lands at an anchorage right by the
   * destination, and after that the walk stops as near as it can (noWay): never a loop.
   */
  private seaInWay() {
    const w = this.game.world!, d = w.dest;
    if (!d || !Array.isArray(d.p) || this.aboard || this.flight) return;
    const goal = this.seaGoal(d) ?? d.p, left = angle(this.pos, goal) * RADIUS, h = this.seaHit;
    if (!h || h.id !== d.id) { this.seaHit = { id: d.id, t: this.clock, best: left }; return; }
    if (left < h.best - SEA_GAIN) { h.best = left; h.t = this.clock; return; }
    if (this.clock - h.t < SEA_PATIENCE) return;
    this.seaHit = null;
    this.nextSeaWay(d);
  }

  /** The next try of the sea ladder (ports.ts nextSeaTry) for d; out of tries: as near as it gets (noWay). */
  private nextSeaWay(d: NonNullable<WorldSave['dest']>) {
    const f = this.sailForce?.id === d.id ? this.sailForce : (this.sailForce = { id: d.id, tries: 0, best: angle(this.pos, d.p) * RADIUS });
    if (!nextSeaTry(this.game.seed, f, this.pos, d.p)) { this.decide('sea', `the sea is in the way to ${d.name} and every way by ship is tried`); this.noWay(true); return; }
    this.sea = null; this.waterKey = '';
    if (freeSail(f)) {
      this.decide('sea', `the sea is in the way to ${d.name} and no harbour route works: the ship shadows the party along the coast`);
      this.signals.toast({ title: 'The ship follows the coast', detail: `No harbour route to ${d.name}: the ship keeps by the party and takes it across wherever it meets the sea.`, tone: 'region' });
      return;
    }
    const t = this.seaTrip(d);
    this.decide('sea', `the sea is in the way to ${d.name} (try ${f.tries}): ${t ? `sail from ${t.board.name} to ${t.land.name}` : 'no way by ship this time'}`);
  }

  /**
   * Todd 2026-12-17: "walking in circles around the same spot again". The destination lies on another
   * landmass and planSea found no harbour route, so the party walks; but the coast walk keeps to the beach
   * (path.ts), so the open sea never stops it (seaInWay) and the sea ladder never climbs: it walks the
   * coast to and fro for good. Once a second on foot (steerToDest): ACROSS_PATIENCE s of free walking
   * without getting ACROSS_GAIN tiles nearer climbs the ladder as meeting the sea does.
   */
  private acrossOnFoot(d: NonNullable<WorldSave['dest']>, left: number, idle: boolean) {
    const seed = this.game.seed;
    if (!this.dockedShip() || this.aboard || this.flight || !seaGridReady(seed)) { this.across = null; return; }
    const lp = landOf(seed, this.pos), ld = landOf(seed, d.p);
    if (lp < 0 || ld < 0 || lp === ld) { this.across = null; return; }
    const a = this.across?.id === d.id ? this.across : (this.across = { id: d.id, best: left, secs: 0 });
    if (left < a.best - ACROSS_GAIN) { a.best = left; a.secs = 0; return; }
    if (!idle || this.battle || this.resting || this.chat || this.inside || this.opening || this.vscene || this.clock < this.pauseUntil) return;
    if (++a.secs < ACROSS_PATIENCE) return;
    a.secs = 0; a.best = left;
    this.decide('sea', `on foot to ${d.name} across the water: no ${ACROSS_GAIN} tiles nearer in ${ACROSS_PATIENCE} s`);
    this.nextSeaWay(d);
  }

  /** Where the docked ship lies (its mooring off the harbour) for drawing, cached per berth. */
  private berthAt: { key: string; p: V3 | null } | null = null;
  private berthDraw(): V3 | null {
    const s = this.game.world!.ship;
    if (!s || this.aboard) return null;
    const key = `${s.h}|${s.p.join()}`;
    if (this.berthAt?.key !== key) { const h = harbourOf(this.game.seed, s); this.berthAt = { key, p: h ? harbourAt(this.game.seed, h).moor : null }; }
    return this.berthAt.p;
  }

  /** Where the airship is parked (null: not the party's yet, or flying). An old save's is parked where the party stands. */
  private parkedShip(): V3 | null {
    const w = this.game.world!;
    if (!has(w.vehicles, 'airship') || this.flight) return null;
    if (!w.airship) w.airship = { p: parkNear(this.game.seed, this.pos, w.vehicles) ?? this.pos };
    else if (onForgeIsle(this.game.seed, w.airship.p) !== onForgeIsle(this.game.seed, this.pos)) {
      // Parked across the Molten Sea from the party (a wipe's camp, a warp): her crew brings her round.
      w.airship = { p: parkNear(this.game.seed, this.pos, w.vehicles) ?? this.pos };
      this.signals.toast({ title: 'The airship comes round', detail: `Her crew flies the airship over ${MOAT_NAME} to the party.`, tone: 'region' });
    }
    return w.airship.p;
  }
  /** The trip to the destination (airship.ts planTrip), planned once per destination and parking spot. */
  private tripTo(d: { id: string; p: V3 }, ship: V3): Trip {
    const v = this.game.world!.vehicles, key = `${d.id}|${d.p.map(x => x.toFixed(7))}|${ship.map(x => x.toFixed(7))}|${v?.ship ?? 0}`;
    if (this.trip?.key !== key) {
      this.trip = { key, plan: planTrip(this.game.seed, this.pos, d.p, ship, v, false) };
      const t = this.trip.plan;
      if (t.fly && t.legs[0].mode === 'walk' && t.legs[0].tiles > 20) this.signals.toast({ title: 'Back to the airship', detail: `The party walks ${Math.round(t.legs[0].tiles)} paces back to where the airship is parked, then flies on toward ${(d as { name?: string }).name ?? 'the next stop'}.`, tone: 'region' });
    }
    return this.trip.plan;
  }
  /** Where the walk to d goes first: the parked airship when the trip there flies (tripTo), else null. */
  private shipGoal(d: { id: string; p: V3; stop?: unknown }): V3 | null {
    const ship = this.flight || d.stop ? null : this.parkedShip();
    if (!ship) return null;
    const t = this.tripTo(d, ship);
    return t.fly && t.land ? ship : null;
  }
  /** A tap in flight: set down by the tapped ground (a tap on the airship or below it: right here). False on the sky. */
  private airshipTap(x: number, y: number): boolean {
    const q = this.groundAt(x, y) ?? (y > this.feetRow() - 34 ? this.pos : null);
    if (!q) return false;
    this.airshipStop(q);
    return true;
  }
  /** A tap on a landmark, town or castle in flight: land by it, walk there, look round, then fly on. */
  private airshipVisit(q: { id?: string; kind?: string; name: string; p: V3 }) {
    const id = q.id ?? spotId(q.p), name = this.markName(q), w = this.game.world!, d = w.dest;
    if (d && (d.stop?.onward ?? d).id === id) {   // where the flight goes anyway: straight on
      if (d.stop) this.setDestination(d.stop.onward);
      this.signals.toast({ title: `Heading for ${name}`, detail: 'The airship is on its way there.' });
      return;
    }
    // Out at sea there is no walking to it: the shore by it.
    this.airshipStop(q.p, WATER[this.chart.tileAt(q.p)] ? undefined : { id, name });
  }
  /** Set down by `asked`; with `place`, off its walls, and the party walks to it before it explores. */
  private airshipStop(asked: V3, place?: { id: string; name: string }) {
    const w = this.game.world!, fl = this.flight!, seed = this.game.seed;
    // Already descending: onto the confirmed ground (for a tapped place it climbs again and goes there).
    const land = fl.phase === 2 && !place ? fl.land! : stopLanding(seed, asked, place ? Math.ceil(peekStructure(seed, place.id)?.R ?? 8) + 6 : 0);
    if (!land) {
      this.signals.toast({ title: 'Nowhere to land there', detail: 'The airship needs a clear patch of open ground. It flies on: tap again over open land.' });
      return;
    }
    const onward = w.dest?.stop?.onward ?? w.explore?.after ?? w.dest
      ?? { id: spotId(fl.to), name: fl.name, p: fl.to };
    const spot = place ? null : spotAt(seed, land), name = place?.name ?? (spot ? spotName(spot) : 'open ground');
    const to = place ? asked : land;
    w.explore = undefined;
    w.dest = place ? { ...place, p: asked, stop: { seconds: 45, walk: 90 + 4 * angle(land, asked) * RADIUS / SPEED, onward } }
      : { id: 'airship-stop', name, p: land, stop: { seconds: 45, onward } };
    fl.manual = false; fl.idle = false;
    if (place && fl.phase === 2) fl.phase = 0;
    if (fl.phase !== 2) {
      fl.land = land; fl.route = flightPath(seed, this.pos, land); fl.checked = false;
    }
    fl.to = to; fl.name = name;
    w.flight = { to, name, land, route: fl.route };
    const secs = Math.round(pathTiles(this.pos, fl.route) / (SPEED * AIR_SPEED));
    if (place) this.signals.toast({ title: `Stopping at ${name}`, detail: `${secs > 10 ? `Landing in about ${secs} seconds. ` : ''}The party walks over to explore it, then flies on. Tap the airship to leave sooner.` });
    else this.signals.toast({ title: 'Stopping to explore', detail: `${secs > 10 ? `Landing in about ${secs} seconds. ` : ''}The party will explore for 45 seconds, then fly on. Tap the airship to leave sooner.` });
  }

  /** Resume a flight if possible. With no long journey, fly on to a nearby place. */
  private returnToAirship(): boolean {
    const w = this.game.world!, ship = this.parkedShip();
    if (!ship) return false;
    const onward = w.dest?.stop?.onward ?? (w.explore ? w.explore.after : w.dest);
    const next = onward && this.tripTo(onward, ship).fly ? onward
      : placesOf(this.game.seed).filter(q => angle(q.p, ship) * RADIUS > 200)
        .sort((a, b) => angle(a.p, ship) - angle(b.p, ship))
        .find(q => planTrip(this.game.seed, this.pos, q.p, ship, w.vehicles, false).fly);
    if (!next) return false;
    const name = 'kind' in next ? shownName(this.game, next) : next.name;   // a place picked for the party may be news to it
    this.endHold('returning to the airship');
    this.manualUntil = 0;
    this.enemy = null; this.treasure = null; this.endDetour();
    if (next === onward) this.setDestination(onward);
    else {
      // If the interruption left only a short walk, keep that errand after the flight.
      const then = onward ? [{ id: onward.id, name: onward.name, p: onward.p, hold: onward.hold,
        vehicle: onward.vehicle, armory: onward.armory }, ...onward.then ?? []] : undefined;
      this.setDestination({ id: next.id, name, p: next.p, then, back: onward?.back });
    }
    this.steerToDest(true);
    if (!this.flight) this.signals.toast({ title: 'Back to the airship', detail: `The party will board and fly to ${name}.`, tone: 'region' });
    return true;
  }

  /** Boarding: at the parked airship, nothing else going on. */
  private canBoard() {
    return !this.battle && !this.inside && !this.travel && !this.opening && !this.vscene && !this.defeat && !this.boat && !this.resting;
  }
  private takeOff(to: V3, name: string, land: V3, route: V3[]) {
    const w = this.game.world!;
    this.flight = { to, name, phase: 0, alt: 0, land, route: route.length ? route.slice() : [land] };
    w.flight = { to, name, land, route: this.flight.route };
    w.airship = undefined;
    this.trip = null;
    this.enemy = null; this.treasure = null; this.path = []; this.endDetour();
    this.signals.sound('embark');
    const walkIn = Math.round(angle(land, to) * RADIUS);
    this.signals.toast({ title: 'All aboard the airship', detail: `Flying to ${name}. Nothing reaches you up here.${walkIn > 8 ? ` No clear ground right by it: the airship sets down ${walkIn} paces out and the party walks in.` : ''}`, tone: 'region' });
  }
  /** Re-aim a flight at a new landing (a new destination, or none: set down near here). */
  private reroute(target: V3, name: string) {
    const fl = this.flight!, w = this.game.world!, seed = this.game.seed;
    fl.to = target; fl.name = name;
    if (w.dest) fl.idle = false;
    const L = bestLanding(seed, target, w.vehicles, { exact: false });
    if (!L) { if (w.flight) { w.flight.to = target; w.flight.name = name; } return; }   // nowhere better: keep to the landing already planned
    fl.land = L.p; fl.route = flightPath(seed, this.pos, L.p); fl.checked = false;
    w.flight = { to: target, name, land: L.p, route: fl.route };
  }
  /**
   * The landing checked on the live chart as the airship comes in (the plan took a cheaper look): a clear
   * field (airship.ts clearField) with nothing else against it; else the nearest one on the chart, else the
   * best clear ground further out.
   */
  private confirmLanding(at: V3): V3 | null {
    const seed = this.game.seed, ch = this.chart, c = ch.toChart(at);
    if (landingVeto(seed, at) === null) return at;
    if (c) {
      const cx = Math.floor(c.x), cy = Math.floor(c.y);
      for (let k = 1; k <= 40; k++) for (let dy = -k; dy <= k; dy++) for (let dx = -k; dx <= k; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== k) continue;
        const x = cx + dx + 0.5, y = cy + dy + 0.5;
        if (!clearField(ch, x, y)) continue;
        const p = ch.fromChart(x, y);
        if (landingVeto(seed, p) === null) return p;
      }
    }
    return landingBy(seed, at, this.game.world!.vehicles);
  }
  /**
   * The airship: lift off, cruise toward the landing (round the storms, airship.ts), set down on the
   * clear ground there and park. The party walks the rest.
   */
  private updateFlight(dt: number, steer: number) {
    const fl = this.flight!, w = this.game.world!, d = w.dest;
    if (!fl.viewReady) {
      // The view climbs with the ship as it lifts off, up to where the player had it on the last flight.
      fl.back ??= this.scout.goal;
      const up = this.airView * fl.alt - this.scout.goal;
      if (up > 0) this.scout.nudge(up, false);
      fl.viewReady = fl.phase > 0;
    } else if (fl.zoomed && this.scout.goal !== this.airView && this.scout.goal >= 1 && this.scout.goal <= LEVEL.high && Number.isInteger(this.scout.goal)) {
      this.airView = this.scout.goal;
      try { localStorage.setItem(AIR_VIEW_KEY, String(this.airView)); } catch { /* private mode */ }
    }
    this.scout.touch();
    if (fl.phase === 0 && (fl.alt = Math.min(1, fl.alt + dt / 2.2)) >= 1) fl.phase = 1;
    // Give a swipe the same grace period as walking, then replan from the new position.
    if (fl.phase < 2 && steer) {
      fl.manual = true;
      if (w.flight) w.flight.route = undefined;  // rebuild from the steered position on reload
      this.manualUntil = this.clock + IDLE_AUTOPILOT;
      w.f = turn(w.p, w.f, steer * TURN_RATE * dt);
    }
    if (fl.manual && this.clock < this.manualUntil) {
      if (fl.alt > 0.3) {
        const speed = SPEED * AIR_SPEED * fl.alt;
        const step = speed * dt;
        const next = walk(w.p, w.f, step);
        if (!stormAt(this.game.seed, next.p)) {
          w.p = next.p; w.f = next.f;
          this.game.distance += step * 4;
          this.moving = true;
        }
      }
      this.pole = norm(cross(w.p, w.f)); w.pole = this.pole;
      return;
    }
    if (fl.manual) {
      fl.manual = false;
      if (fl.land) {
        fl.route = flightPath(this.game.seed, this.pos, fl.land);
        if (w.flight) w.flight.route = fl.route;
        fl.checked = false;
      }
    }
    if (fl.phase < 2) {
      if (!d) { if (!fl.idle) { fl.idle = true; this.reroute(this.pos, fl.name); } }
      else if (Array.isArray(d.p) && angle(d.p, fl.to) > 1e-7) this.reroute(d.p, d.name);
      if (!fl.land) { this.reroute(fl.to, fl.name); if (!fl.land) fl.land = parkNear(this.game.seed, this.pos, w.vehicles) ?? this.pos; fl.route = [fl.land]; }
    }
    // Passed a waypoint (round a storm): on to the next.
    while (fl.route.length > 1 && angle(this.pos, fl.route[0]) * RADIUS < 2) { fl.route.shift(); if (w.flight) w.flight.route = fl.route; }
    const target = fl.route[0] ?? fl.land!, left = angle(this.pos, target) * RADIUS;
    if (fl.alt > 0.3 && left > 0.05) {
      w.f = tangent(w.p, [target[0] - w.p[0], target[1] - w.p[1], target[2] - w.p[2]]);
      const step = Math.min(left, SPEED * AIR_SPEED * dt * (fl.phase === 2 ? 0.4 : Math.min(1, fl.alt)));
      w.p = flyToward(w.p, target, step);
      w.f = tangent(w.p, w.f);
      this.game.distance += step * 4;
      this.moving = true;
      this.pole = norm(cross(w.p, w.f)); w.pole = this.pole;
    }
    const toLand = angle(this.pos, fl.land!) * RADIUS;
    // Coming in: check the landing on the live chart (never set down on anything but clear ground).
    if (fl.phase === 1 && !fl.checked && fl.route.length <= 1 && toLand < 20 && this.clock >= (fl.retryAt ?? 0)) {
      fl.checked = true;
      const ok = this.confirmLanding(fl.land!);
      if (ok && angle(ok, fl.land!) > 1e-9) { fl.land = ok; fl.route = [ok]; if (w.flight) { w.flight.land = ok; w.flight.route = fl.route; } }
      else if (!ok) { fl.checked = false; fl.retryAt = this.clock + 5; this.reroute(fl.to, fl.name); }
    }
    if (fl.phase === 1 && fl.checked && fl.route.length <= 1 && angle(this.pos, fl.land!) * RADIUS < 1.5) fl.phase = 2;
    if (fl.phase === 2 && (fl.alt = Math.max(0, fl.alt - dt / 2.2)) <= 0) {
      const land = fl.land!;
      this.flight = null; w.flight = undefined;
      w.airship = { p: land };
      if (d?.stop && d.stop.walk === undefined) d.p = land;
      this.trip = null;
      this.boat = false; this.boatT = 0; this.wade = 0;
      if (!this.peacefulView) this.scout.set('walk');
      else if (this.scout.goal > (fl.back ?? 0)) this.scout.nudge((fl.back ?? 0) - this.scout.goal, false);
      this.sidestep.reset(); this.haulRig.release(); this.shove = null;
      this.signals.sound('land');
      const walkIn = d ? Math.round(angle(land, d.p) * RADIUS) : 0;
      if (!d?.stop || d.stop.walk !== undefined) this.signals.toast({ title: 'Landed', detail: `The airship sets down on clear ground${d ? ` near ${d.name}` : ''} and waits here.${walkIn > 8 ? ` ${walkIn} paces on foot from here.` : ''}`, tone: 'region' });
      this.signals.save();
      return;
    }
  }

  private startVehicleScene(id: VehicleId, townName?: string) {
    if (this.vscene || has(this.game.world!.vehicles, id) || this.battle || this.inside || this.travel || this.defeat || this.opening || this.flight) return;
    // The maker's town: the main quest's, or (a quest from a block, quests/engine.ts) the one it sent the party to.
    const town = townName ?? vehicleQuest(this.game.seed, id).town.name, m = makerLines(id, town);
    this.vscene = { id, town, lines: m.lines, line: 0, t: 0, phase: 'talk', reveal: m.reveal, detail: m.detail };
    this.enemy = null; this.path = [];
    if (!this.peacefulView) this.scout.dropFor();
    this.signals.sound('select');
  }
  private updateVehicleScene(dt: number) {
    const s = this.vscene!;
    s.t += dt;
    if (s.phase === 'talk' && s.t > 2.6 + s.lines[s.line].length * 0.05) this.nextVehicleLine();
    else if (s.phase === 'build' && s.t > 4.5) { s.phase = 'talk'; this.nextVehicleLine(); }
    else if (s.phase === 'reveal' && s.t > 6.5) this.endVehicleScene();
  }
  private nextVehicleLine() {
    const s = this.vscene!;
    s.t = 0;
    if (s.line < s.lines.length - 1) {
      s.line++;
      if (s.lines[s.line] === '...') { s.phase = 'build'; this.signals.sound('select'); }
      return;
    }
    s.phase = 'reveal';
    const w = this.game.world!;
    unlock(w.vehicles ??= { m: 1 }, s.id);
    // The airship waits on clear ground outside the maker's town (airship.ts).
    if (s.id === 'airship') w.airship = { p: parkNear(this.game.seed, this.pos, w.vehicles) ?? this.pos };
    this.waterKey = '';
    this.gateNoted = '';
    this.signals.sound('victory');
    this.events.emit('vehicle_unlocked', { id: s.id, town: s.town });
    this.signals.save();
  }
  private endVehicleScene() {
    const s = this.vscene!;
    this.vscene = null;
    this.signals.toast({ title: s.reveal, detail: s.detail, tone: 'level' });
  }
  /** A tap during the maker's scene: on to the next line (the build beat and the reveal's first second hold). */
  private tapVehicleScene() {
    const s = this.vscene!;
    if (s.phase === 'talk') this.nextVehicleLine();
    else if (s.phase === 'reveal' && s.t > 1.2) this.endVehicleScene();
    return true;
  }

  /** The maker's scene, over the world: a dialogue box with their portrait, the build beat, then the reveal. */
  private drawVehicleScene() {
    const s = this.vscene;
    if (!s) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.textAlign = 'left';
    if (s.phase === 'reveal') {
      // The reveal: dim the world, a burst of light, the vehicle large in the middle.
      const k = clamp(s.t / 0.6, 0, 1);
      ctx.globalAlpha = 0.6 * k; box(ctx, '#0b1022', 0, 0, W, H);
      ctx.globalAlpha = k;
      const cx = W / 2, cy = 150;
      for (let r = 0; r < 12; r++) {
        const a = r / 12 * Math.PI * 2 + this.clock * 0.4;
        ctx.strokeStyle = r % 2 ? '#ffe9a655' : '#ffffff33'; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * 140, cy + Math.sin(a) * 140); ctx.stroke();
      }
      ctx.save();
      ctx.translate(cx, cy + (s.id === 'airship' ? 40 : 10) - Math.round((1 - k) * 20));
      const sc = s.id === 'canoe' ? 1.6 : s.id === 'ship' ? 1.05 : 0.6;
      ctx.scale(sc, sc);
      if (s.id !== 'airship') { box(ctx, '#3c78b0', -80, -1, 160, 8); box(ctx, '#bfe6ff', -80, -1, 160, 1); }
      this.drawVehicleSprite(s.id, true, 0);
      ctx.restore();
      ctx.font = `bold 10px ${PIXEL_FONT}`; ctx.textAlign = 'center';
      ctx.fillStyle = ink; ctx.fillText(s.reveal, cx + 1, 61);
      ctx.fillStyle = '#ffd34d'; ctx.fillText(s.reveal, cx, 60);
      ctx.font = `bold 7px ${PIXEL_FONT}`; ctx.fillStyle = '#fff6e0';
      wrap(s.detail, 34, 4).forEach((l, i) => ctx.fillText(l, cx, 236 + i * 9));
      if (s.t > 1.2) { ctx.fillStyle = '#bfe6ff'; ctx.fillText('Tap to continue', cx, 280); }
      ctx.restore();
      return;
    }
    const m = MAKERS[s.id];
    const bx = 6, bh = 74, by = H - bh - 52, bw = W - 12;
    box(ctx, ink, bx - 1, by - 1, bw + 2, bh + 2);
    box(ctx, '#1c2440', bx, by, bw, bh);
    box(ctx, '#3a4a7a', bx, by, bw, 2);
    ctx.save(); ctx.translate(bx + 4, by + 6); makerPortrait(ctx, s.id); ctx.restore();
    ctx.font = `bold 7px ${PIXEL_FONT}`;
    ctx.fillStyle = '#ffd34d'; ctx.fillText(m.npc, bx + 40, by + 11);
    ctx.fillStyle = '#9ab0d8'; ctx.fillText(`${m.trade} · ${s.town}`, bx + 40, by + 20);
    if (s.phase === 'build') {
      ctx.fillStyle = '#fff6e0';
      ctx.fillText('The yard works through the night...', bx + 6, by + 46);
      const k = clamp(s.t / 4.5, 0, 1);
      box(ctx, ink, bx + 6, by + 54, bw - 12, 8); box(ctx, '#ffd34d', bx + 7, by + 55, Math.round((bw - 14) * k), 6);
      if ((Math.floor(this.clock * 6) & 1) === 0) box(ctx, '#fff6c0', bx + 8 + Math.round((bw - 18) * k), by + 50, 2, 2);
    } else {
      const text = s.lines[s.line], shown = text.slice(0, Math.floor(s.t * 45));
      ctx.fillStyle = '#fff6e0';
      wrap(shown, 33, 5).forEach((l, i) => ctx.fillText(l, bx + 6, by + 34 + i * 8));
      ctx.fillStyle = '#9ab0d8'; ctx.textAlign = 'right';
      ctx.fillText(`${s.line + 1}/${s.lines.length} ▸`, bx + bw - 4, by + bh - 3);
    }
    ctx.restore();
  }

  /** One vehicle with the crew aboard, round the current origin (waterline / deck at y = 0). */
  private drawVehicleSprite(id: VehicleId, moving: boolean, alpha = 1) {
    const ctx = this.ctx, g = this.game;
    const crew = (dy: number, seated: boolean) => {
      for (let i = 0; i < 4; i++) {
        const seat = boatPose(i);
        ctx.save();
        ctx.translate(seat.x, seat.y + dy + Math.round(Math.sin(this.clock * 3 + i) * 0.6));
        avatar(ctx, g.heroes[i].job, seated ? 0 : this.clock + i / 11, item(g, i * 3, g.gear[i * 3], false), 0, 0, false, heroDress(g, i));
        ctx.restore();
      }
    };
    void alpha;
    if (id === 'canoe') { canoeBack(ctx, this.clock); crew(3, true); canoeFront(ctx, this.clock, moving, [0, 1, 2, 3].map(i => boatPose(i).x)); }
    else if (id === 'ship') { shipBack(ctx, this.clock, moving); crew(-10, false); shipFront(ctx, this.clock, moving); }
    else drawDeck(ctx, this.displayAirship(0.9 + 0.35 * Math.sin(this.clock)));
  }

  /**
   * Inside a town's or castle's walls (huge landmarks: the whole walled place, not just its middle).
   * `id`: that place only; otherwise any town, port or castle (not ruins) on the chart.
   */
  private withinWalls(p: V3, id?: string) {
    for (const { s } of this.chart.structs ?? []) {
      if (id ? s.id !== id : s.kind === 'ruins' || s.kind === 'landmark' || s.kind === 'forge') continue;
      if (angle(s.p, p) * RADIUS < s.R + 1) return true;
    }
    return false;
  }

  private explore(dt = 1 / 30) {
    const g = this.game;
    // lookout.ts: a fresh party walks a little way from the start before anything appears.
    // Just arrived where it was sent (arrivedAt): no new group springs up to hold it out of the
    // place while it walks in (a quest-wanted spawn kept a party from entering its town).
    if (!this.enemy && this.clock >= this.nextEnemy && this.arrivedAt && this.clock < this.arrivedAt.until) { this.nextEnemy = this.clock + 1; return; }
    if (!this.enemy && this.clock >= this.nextEnemy && startCalm(g.totalKills, angle(this.pos, this.planet.spawn) * RADIUS)) { this.nextEnemy = this.clock + 1; return; }
    if (!this.enemy && this.clock >= this.nextEnemy) {
      const roll = hash(g.seed, ++this.spawnCount, this.region);
      // Fights read best in the open (t299u): of a few spots ahead, take the clearest; in the thick of
      // a grove, wait a moment (up to a few tries) for the party to walk out into a clearing.
      const side0 = ((roll >>> 16) % 3 - 1) * 0.6;
      let p = this.ahead(10, side0), best = Infinity;
      for (const [fwd, side] of [[10, side0], [10, 0], [12, -0.6], [12, 0.6], [14, 0], [8, 0]]) {
        const q = this.ahead(fwd, side);
        if (this.chart.blocked(q) || !this.reachable(q)) continue;
        // Towns and castles are safe: nothing springs up inside their walls.
        if (this.withinWalls(q)) continue;
        // From the ship only the sea's own creatures: nothing on the shore ahead (Todd 2026-12-21).
        if (this.shipAfloat && (!this.openSeaAt(q) || this.icebergs(q, 2).length)) continue;
        // Crowding around the spot and halfway back to the party (the battle lane).
        const c = this.chart.crowd(q, 3) + this.chart.crowd(this.ahead(fwd / 2, side / 2), 2);
        if (c < best) { best = c; p = q; }
      }
      if (best === Infinity) { this.nextEnemy = this.clock + 1; return; }
      if (best > 4 && this.spawnWaits < 3) { this.spawnWaits++; this.nextEnemy = this.clock + 1.5; return; }
      this.spawnWaits = 0;
      // The roster follows the biome blend under the spawn: palette B with probability mix (design §2.8).
      const bl = this.chart.blendAt(p);
      const pal = familyOf(bl ? ((roll >>> 24) / 256 < bl.t ? bl.b : bl.a) : this.palette);   // climates: a look's monster family
      const boss = false;
      const tile = this.chart.tileAt(p), saltwater = this.chart.saltwater(p);
      const sea = saltwater && this.kindAt(p) === WaterKind.Ocean;
      const freshwater = (tile === Tile.Shallows && !saltwater) || tile === Tile.Marsh || tile === Tile.River;
      // [groups] 1-6 monsters (foe-group.ts groupSize); the danger level stands in for 1.0's region.
      const lvl = g.level;
      // [fight-pace] Fewer fights, bigger ones: one more monster than the lands' usual group (not in the home lands).
      const fresh = g.totalKills < 6;
      const n = Math.min(MAX_GROUP, groupSize(Math.min(9, Math.floor(lvl)), lvl - Math.floor(lvl), hash(g.seed, this.spawnCount, 913), fresh) + (fresh ? 0 : wildMore(homeShare(lvl))));
      // A Great monster leads groups of up to five (six never leaves room for its size).
      const gentle = gentleFight(g.totalKills);   // lookout.ts: a new party's first fights are plain ones
      const size = boss ? 3 : !gentle && n <= 5 && (roll >>> 8) % 100 < WILD_GREAT * 100 ? 2 : 1;
      // [t416u] Every wild fight is a species of the home under the spawn (monsters/species.ts): the
      // isle's mist, the sea, the high or wet ground (fauna.ts), else the biome; about 2% are its rare.
      const isle = !sea && inIsle(g.seed, p);
      const fauna: FaunaPick = saltwater || isle || (gentle && !freshwater) ? { kind: 'biome' } : this.faunaAt(p, roll, freshwater);
      // [variety] The hour and the ground round the spawn decide which rule-bound species may come
      // (monsters/species.ts canSpawn): night or day ones, lava, forest, sand, sea and mountain ones.
      // A new party's gentle first fights keep the everyday rosters (no context).
      const sctx = gentle ? undefined : this.spawnCtx(p, sea, freshwater);
      const home = spawnHome(pal, sea, isle, fauna, sctx, (hash(g.seed, roll, 417) % 10000) / 10000);
      const wild = wildSpecies(home, fauna, gentle ? 1 : (hash(g.seed, roll, 416) % 10000) / 10000, roll, roll, size as 1 | 2, sctx);
      const { look, rare, name } = wild, archetype = look.archetype, special = look.special;
      const enemy: Target = { p, look, name, boss, level: g.level, rare };
      // A rare always comes alone; so do sea monsters with their own art (kraken, ghost whale) and the giants.
      const count = special || rare || wild.species.rule?.solo ? 1 : n;
      const groupHome = home === HOME.Highlands || (home === HOME.Riverbanks && !freshwater) ? pal : home;
      if (count > 1) this.rollGroup(enemy, count, roll, groupHome, sctx);
      // [t399u] The party sizes the group up (value, risk, urgency), and the group has a temper.
      enemy.traits = foeTraits(g.seed, roll, archetype);
      const wanted = questWants(g, [enemy.look, ...(enemy.group ?? []).map(m => m.look)].map(l => l.special ?? ARCHETYPES[l.archetype] ?? 'Beast'), pal, sea);
      enemy.pick = pickBattle(g, {
        hp: this.healGoal || badlyHurt(g) ? 0 : g.hp ?? 1, power: this.power, level: enemy.level ?? g.level, size: look.size, count: enemy.group?.length ?? 1,
        need: nextNeed(g), urgent: !!g.world!.dest, behind: farming(g.world!, this.power),
        quest: wanted,
      });
      // [level-gap] Far below the party (and not a rare or a kill-quest target): no stop, no chase;
      // the party walks on, and touching it swats it in passing (swat()).
      enemy.swat = passThrough({ gap: levelGapOf(g, enemy.level ?? g.level), boss, rare, quest: wanted, interior: !!this.inside });
      if (enemy.swat) enemy.pick = { choice: 'ignore', why: 'trivial' };
      // [fieldtap] A rare is worth the detour even when it is no test (the Golden Jelly at level 17):
      // the party goes for it on its own; a tap sends it sooner. Too dangerous, it still needs a tap.
      if (rare && enemy.pick.choice === 'ignore') enemy.pick = { choice: 'fight', why: 'needed' };
      // The ship keeps its course: it goes round whatever no quest wants (a tap still sends it in).
      if (this.shipAfloat && enemy.pick.choice === 'fight' && !wanted && !rare) enemy.pick = { choice: 'ignore', why: 'urgent' };
      enemy.born = this.clock;
      this.decide('foe', `${name}${count > 1 ? ` x${count}` : ''} Lv ${(enemy.level ?? g.level).toFixed(1)} ${(angle(p, this.pos) * RADIUS).toFixed(1)} tiles off: ${enemy.pick.choice} (${enemy.pick.why}), ${enemy.traits?.temper ?? '?'}${this.healGoal ? ', on a healing trip' : ''}`);
      if (rare) this.heroFloats.push({ text: `A ${name}!`, color: '#ffe066', age: 0, x: 0, y: -12 });
      this.enemy = enemy;
    }
    if (this.enemy) {
      const species = speciesById(this.enemy.look.species);
      if (this.shipAfloat && species?.home !== HOME.Sea) this.dropFoe('left ashore');
      else if (this.boat && this.vessel === 'canoe' && species?.home === HOME.Sea) this.dropFoe('left at sea');
    }
    if (this.enemy) {
      const e = this.enemy;
      // [fieldtap] A rare is shy: if nobody reaches it (or taps it) in time, it hops away.
      if (e.rare && rareFlees(this.clock - (e.born ?? this.clock), !!e.tapped)) {
        this.heroFloats.push({ text: `${e.name} hopped away!`, color: '#ffd27a', age: 0, x: 0, y: -12 });
        this.events.emit('encounter', { name: e.name, choice: e.pick?.choice ?? 'fight', outcome: 'fled', text: `${e.name} slipped away.` });
        this.enemy = null; this.quiet('passed');
        return;
      }
      // Enemies are solid: the party may dodge round a group, never walk through it. Touching is a fight.
      if (this.touchingFoe()) {
        if (e.swat) { this.tooEasy(e); return; }
        this.decide('bump', `touched ${e.name} (${e.pick?.choice ?? 'fight'}${e.chase ? `, chase ${e.chase.outcome}` : ''}): fight`);
        if (this.passingUp(e)) {
          this.events.emit('encounter', { name: e.name, choice: e.pick!.choice, outcome: 'touched', text: `Walked into ${e.name}!` });
          this.heroFloats.push({ text: 'bumped!', color: '#ff8a7a', age: 0, x: 0, y: -12 });
        }
        this.startBattle(e);
        this.enemy = null;
        return;
      }
      // [t399u] Groups the party passes up: a provoked one gives chase, and the faster side wins.
      if (this.passingUp(e)) {
        const d = angle(e.p, this.pos) * RADIUS;
        if (e.left) {
          // [too-easy] One walked past that keeps on the party (in the way, or the party stopped beside it) is a nuisance: swat it.
          if (e.easy !== undefined) {
            e.left = false;
            const on = this.touchingFoe();
            e.left = true;
            e.easy = on ? e.easy + dt : 0;
            if (e.easy > NUISANCE_S) { e.left = false; this.decide('swat', `${e.name}: a nuisance, stayed on the party ${NUISANCE_S} s`); this.swat(e); return; }
          }
          if (d > 26) { this.dropFoe('out of range'); }
          return;
        }
        if (!e.chase && !e.swat && e.traits && provoked(e.traits, d)) {
          const pace = partyPace(g);
          e.chase = { outcome: chase(e.traits, pace), t: 0, ambush: ambushed(e.traits, pace) };
          this.decide('chase', `${e.name} gives chase at ${d.toFixed(1)} tiles: it will ${e.chase.outcome === 'caught' ? 'catch the party' : 'fall behind'}`);
        }
        if (e.chase) {
          e.chase.t += dt;
          // The chaser closes in when it is the faster, and falls behind when it is not.
          const pace = e.chase.outcome === 'caught' ? 1.7 : 0.75;
          const to = bearingTo(e.p, this.pos);
          if (d > 0.8) e.p = walk(e.p, to, Math.min(d - 0.8, SPEED * pace * dt)).p;
          if (e.chase.outcome === 'escaped' && (e.chase.t > 4 || d > e.traits!.aggro + 8)) { this.skipped(e, 'fled!'); return; }
        } else if (!e.passed && d < 6) e.passed = true;
        else if (e.passed && d > 8) { this.skipped(e, e.pick!.choice === 'avoid' ? 'fled!' : 'ignored'); return; }
        if (!e.chase || e.chase.outcome === 'escaped') {
          if (d > 26) { this.dropFoe('out of range'); }
          return;
        }
      }
      const l = this.local(this.enemy.p);
      // A group stops the party a step further out (its front row stands a little ahead).
      const engage = this.shipAfloat ? this.foeRoom(this.enemy) : this.enemy.boss ? 3 : this.enemy.group ? 2.2 : 1.5;
      const near = Math.hypot(l.side, l.fwd) < engage;
      if (near) {
        if (e.chase?.ambush) this.heroFloats.push({ text: 'ambushed!', color: '#ff8a7a', age: 0, x: 0, y: -12 });
        if (e.chase) {
          const outcome = e.chase.ambush ? 'ambushed' : 'caught';
          this.events.emit('encounter', { name: e.name, choice: e.pick!.choice, outcome, text: outcome === 'ambushed' ? `Ambushed by ${e.name}!` : `${e.name} ran the party down.` });
        }
        this.startBattle(this.enemy);
        if (e.chase?.ambush && this.battle) this.battle.ambush = true;
        this.enemy = null;
      } else if (Math.hypot(l.side, l.fwd) > 26) {
        // 26 tiles is well off screen (the view spans about 9 tiles to each side and 21 ahead).
        this.dropFoe('out of range');
      }
    }
  }

  /** [fieldtap] A rare's purse on top of its treasure: gold (in chest units) and maybe Purple Gems. */
  private rareBounty(foe: Target) {
    const g = this.game, r = rareBounty(foe.look.species, hash(g.seed, g.totalKills, 419));
    const jelly = foe.look.species === GOLDEN_JELLY;
    const gold = liveGold(g, chestGold(g, r.chests)), xp = Math.round(xpMinutes(g, jelly ? XP_MINUTES.jelly : XP_MINUTES.rare) * xpGap(g, foe.level ?? g.level));
    earnGold(g, gold, 'rare_bounty'); earnXp(g, xp, 'rare_bounty', livingOf(g));
    if (r.gems) earnGems(g, r.gems, 'rare_bounty');
    this.rewardFloats.push({ text: xpFloatText(g, xp, format), color: xp > 0 ? '#9ff0c8' : '#b8b8c8', age: -0.1, x: 0, y: -10 });
    this.rewardFloats.push({ text: `+${format(gold)} gold`, color: '#ffe066', age: -0.2, x: 0, y: 10 });
    if (r.gems) this.rewardFloats.push({ text: `+${r.gems} Purple Gem`, color: '#d8a8ff', age: -0.45, x: 0, y: 20 });
    this.signals.sound('chest');
    this.signals.toast({
      title: jelly ? 'Golden Jelly popped!' : `Rare: ${foe.name}!`,
      detail: `${jelly ? 'It burst into a shower of coins' : 'A rare catch'}: +${format(xp)} XP, +${format(gold)} gold${r.gems ? `, +${r.gems} Purple Gem` : ''}, and its treasure.`,
      tone: 'loot',
    });
  }

  /**
   * [fieldtap] Wayside folk (roadfolk.ts): loaded near their homes, pottering about, still there when
   * the party turns round or walks off and comes back; unloaded only far away. Tap them to chat.
   */
  private updateRoad(dt: number) {
    if (this.talk && (this.talk.t -= dt) <= 0) { this.talk = null; this.talker = null; }
    if (this.travel) return;
    const chart = this.walkChart;
    this.folk.update(this.pos, chart.pois, dt, q => chart.blocked(q) || chart.water(q));
  }

  /** [fieldtap] The nearest town or port within `tiles`, with its compass direction from the party. */
  private nearTown(tiles: number) {
    const p = this.pos;
    let best: { id: string; name: string; dir: string } | null = null, bd = tiles;
    for (const q of this.walkChart.pois) {
      if (q.kind !== 'town' && q.kind !== 'port') continue;
      const d = angle(q.p, p) * RADIUS;
      if (d >= bd) continue;
      bd = d; best = { id: q.id, name: q.name, dir: compass(bearingBetween(p, q.p, this.planet.spawn)) };
    }
    return best;
  }

  /** [fieldtap] Chat with the wayside traveller: their line, and (off cooldown) a small gift of gold. */
  private talkToNpc(n: Folk) {
    const g = this.game, w = g.world!;
    this.talker = n.id;
    markTalked(g, n.id);   // [npc-talk] the party will not go out of its way for them again
    n.to = null; n.pause = Math.max(n.pause, 4);   // stops to talk
    stopForTalk(n, this.pos);   // [lively] drops the work or the chat and faces the party
    const rare = raresOf(familyOf(this.palette))[0]?.name;
    const home = placeById(g.seed, n.id.split('#')[0]), town = this.nearTown(60) ?? undefined;
    // Folk know their own country: they call the place the party is bound for by its name, and then so does the party.
    const goal = w.dest && isUnknownName(w.dest.name) ? this.poiById(w.dest.id) : null;
    const line = this.hear(npcLine(g.seed, n.n, n.spec.kind, { area: this.placeName, home: home?.name, dest: goal?.name ?? w.dest?.name, town, rare, level: g.level }, n.talked++),
      [home, town, goal].filter(q => !!q));
    const lines = wrap(line, 30, 7), said = [line];
    let gift = false;
    if (n.talked === 1 && npcGift(Date.now(), w.npcGift, g.seed, n.n)) {
      const gold = liveGold(g, chestGold(g, 0.4));
      earnGold(g, gold, 'npc_gift');
      w.npcGift = Date.now();
      gift = true;
      said.push(giftLine(n.spec.kind, format(gold)));
      lines.push(...wrap(said[1], 30, 3));
      this.rewardFloats.push({ text: `+${format(gold)} gold`, color: '#ffe066', age: 0, x: 0, y: 0 });
      this.signals.sound('chest');
    } else this.signals.sound('select');
    this.talk = { name: n.name, lines, t: 4 + lines.length * 1.1, gift };
    this.heard(n.name, n.spec.title, said);   // [talk-zoom] the talk log
    this.events.emit('npc_met', { castleId: 'road', role: 'villager', name: n.name });
  }

  /** [talk-zoom] Into the talk log (talk-log.ts): who said what, here (the town inside one, else the region), now. */
  private heard(name: string, kind: string, said: string[]) {
    // Todd 2026-12-15: what people say stays TALK_LINGER s longer, then flies into the HUD tools' ⋯ button.
    const b = this.inside ? this.inside.bubble : this.talk;
    if (b && !b.logged) { b.logged = true; b.t += TALK_LINGER; }
    logTalk(this.game, { name, kind: kind.charAt(0).toUpperCase() + kind.slice(1), where: this.inside?.plan.name ?? this.placeName ?? '', lines: said.map(text => ({ who: name, text })) });
  }

  /**
   * [fieldtap] A tap on the walking scene, against what is tappable this frame. Returns true when
   * it hit something (a monster is charged, a traveller talks, a chest is fetched).
   */
  private tapField(x: number, y: number, cssPerUnit: number, foesOnly = false, looking = false): boolean {
    const hit = hitTest(foesOnly ? this.tapBoxes.filter(b => b.kind === 'foe' || b.kind === 'rare') : this.tapBoxes, x, y, cssPerUnit);
    if (!hit) {
      // A tap off the speech bubble closes it (and is used up, so it does not also steer).
      if (this.talk && !looking) { this.talk = null; return true; }
      return false;
    }
    this.ripples.push({ x, y, t: 0, color: RING[hit.kind] });
    this.hops[hit.id] = this.clock;
    if ((hit.kind === 'foe' || hit.kind === 'rare') && this.enemy) {
      const e = this.enemy, was = e.tapped;
      engageOnTap(e);
      if (!was) tele.tapToFight(this.game, this, e, e.level ?? this.game.level, hit.kind === 'rare');   // [analytics]
      if (!was) this.heroFloats.push({ text: hit.kind === 'rare' ? 'After it!' : 'Charge!', color: '#ffb36b', age: 0, x: 0, y: -12 });
      this.manualUntil = 0;   // the party takes the lead again (no drag heading holding it)
      this.endHold(`tapped ${e.name}`);
      if (!this.peacefulView && this.scout.up) this.scout.dropFor();   // tapped from up high: come down and watch the charge, then back up
      this.signals.sound('select');
      return true;
    }
    const who = hit.kind === 'npc' ? this.folk.get(hit.id) : undefined;
    if (who) { this.talkToNpc(who); return true; }
    if (hit.kind === 'chest' && this.treasure) {
      if (!this.treasure.tapped) this.heroFloats.push({ text: 'Treasure!', color: '#fff0a0', age: 0, x: 0, y: -12 });
      this.treasure.tapped = true;
      this.manualUntil = 0;
      this.endHold('tapped a chest');
      this.signals.sound('select');
      return true;
    }
    return false;
  }

  /** [fieldtap] What can be tapped right now (screen boxes), for QA and tests in the browser. */
  get tapTargets(): readonly TapBox[] { return this.tapBoxes; }

  /** [fieldtap] QA: put a monster (`rare`: the region's rare), a traveller or a chest a few steps ahead. */
  qaSpawn(kind: 'foe' | 'rare' | 'npc' | 'chest') {
    const g = this.game;
    if (kind === 'npc') {
      // A real home is better (they persist); this drops one a few steps ahead for a quick look.
      const n = 0x5eed, who = npcOf(g.seed, n), p = this.ahead(7, -2.4);
      this.folk.folk.set('qa#0', { id: 'qa#0', n, spec: who.spec, name: who.name, home: p, p, to: null, pause: 2, face: 1, emote: null, talked: 0, step: 0 });
      return true;
    }
    if (kind === 'chest') { this.treasure = { p: this.ahead(6, 1.2), tier: 1 }; return true; }
    const s = kind === 'rare' ? raresOf(familyOf(this.palette))[0] ?? speciesById(GOLDEN_JELLY) : localsOf(familyOf(this.palette))[0];
    if (!s) return false;
    const look = { archetype: s.family, hue: s.hue, size: 2 as const, seed: 7, special: s.special, species: s.id, trait: s.trait, hue2: s.hue2, shiny: kind === 'rare' };
    this.enemy = { p: this.ahead(10, kind === 'rare' ? 0.4 : 3), look: kind === 'rare' ? look : { ...look, size: 1, shiny: false }, name: s.name, boss: false, level: g.level, rare: kind === 'rare',
      traits: { temper: 'passive', aggro: 0, speed: 1 }, pick: { choice: kind === 'rare' ? 'fight' : 'ignore', why: 'trivial' }, born: this.clock };
    return true;
  }

  /**
   * [level-gap] Todd 2026-12-12: "Even if monsters run up to me and we make contact, I shouldn't have
   * to stop to fight them if they're so far below my level." A swat in passing: the foe falls at once
   * through the normal kill path (startBattle + finish: kill events, quest progress, bestiary, XP at
   * the level-gap falloff, drops, analytics), with a small hit and no stop or victory pause.
   */
  /** [too-easy] Todd 2026-12-13: far below the party and no XP in it: no fight, no kill. A "too easy" float and the party walks on through. */
  private tooEasy(e: Target) {
    this.decide('easy', `${e.name}: too easy, walked past (gap ${levelGapOf(this.game, e.level ?? this.game.level).toFixed(1)})`);
    this.events.emit('encounter', { name: e.name, choice: 'ignore', outcome: 'ignored', text: `Too easy: walked past ${e.name}.` });
    this.heroFloats.push({ text: 'too easy', color: '#cfe8ff', age: 0, x: 0, y: -12 });
    e.left = true; e.easy = 0;
  }

  private swat(e: Target) {
    this.decide('swat', `${e.name}: swatted in passing (gap ${levelGapOf(this.game, e.level ?? this.game.level).toFixed(1)})`);
    this.startBattle(e);
    const b = this.battle;
    this.enemy = null;
    if (!b) return;
    b.swat = true;
    this.swatted = e;
    for (const m of b.foes) m.hp = 0;
    b.hp = 0; b.dealt = b.max;
    this.finish(true);
    this.heroFloats.push({ text: 'swat!', color: '#ffd27a', age: 0, x: 0, y: -12 });
    this.signals.sound('hit');
    this.quiet('passed');
  }

  /**
   * [level-gap] The nudge onward: far over the lands' level, once per zone entry and at most every
   * HINT_COOLDOWN_MS (persisted in the save), a toast naming the way to lands that fit the party.
   */
  private checkGapHint() {
    const g = this.game, w = g.world!;
    if (this.clock < this.nextGapHint) return;
    this.nextGapHint = this.clock + 5;
    if (this.inside || this.inTown || this.battle || this.flight || this.travel || this.opening || this.resting || this.region < 0) return;
    const now = Date.now();
    if (!hintDue(landGapOf(g, this.placeLevel), this.region, now, w)) return;
    const h = zoneHintFor(g, this.pos, this.heading);
    if (!h) return;
    w.gapHintAt = now; w.gapHintZone = this.region;
    this.weakHintAt = this.clock;   // the generic "too easy here" hint keeps its distance
    this.decide('hint', `outgrown: ${h.detail} (${Math.round(h.tiles)} tiles)`);
    this.signals.toast({ title: h.title, detail: h.detail, tone: 'region' });
  }

  /** [fight-pace] Nothing new springs up for a while: a stretch of road to walk and look around (bigworld/fight-pace.ts). */
  private quiet(kind: 'fight' | 'passed') {
    const g = this.game;
    this.nextEnemy = this.clock + lull(kind, {
      roll: hash(g.seed, this.spawnCount, 27), gentle: gentleFight(g.totalKills), hunt: onHunt(g, familyOf(this.palette), this.shipAfloat),
    });
  }

  /** Forget the current wild group (well off screen): a lull before the next. */
  private dropFoe(why: string) {
    if (this.enemy) this.decide('foe', `${this.enemy.name}: dropped, ${why}`);
    this.enemy = null; this.quiet('passed');
  }

  /** [t399u] A wild group the party chose not to fight (and has not been run down by yet). */
  private passingUp(e: Target) { return !!e.pick && e.pick.choice !== 'fight'; }

  /** The current foe's bodies on the chart (contact.ts), laid out as the map draws the group. */
  private foeBodiesNow(): Obstacle[] {
    const e = this.enemy, out = this.bodies;
    out.length = 0;
    const c = e && this.chart.toChart(e.p);
    if (!e || !c || e.left) return out;
    const a = this.camAxes;
    const members = e.group ? e.group.map(m => ({ side: m.side, fwd: m.fwd, size: m.look.size, bulk: bulkOf(m.look) })) : [{ side: 0, fwd: 0, size: e.look.size, bulk: bulkOf(e.look) }];
    return foeBodies(c.x, c.y, a.fx, a.fy, a.rx, a.ry, members, out);
  }

  /**
   * Todd: "If they touch, they fight." Whether any hero's feet overlap the current foe's bodies: the
   * feet as last drawn (sidestep.ts), or the party's own point when no frame placed them lately.
   */
  private touchingFoe(): boolean {
    // The ship is far wider than a hero's feet: the hull bumps it before sailing over it.
    if (this.shipAfloat && this.enemy) return !this.enemy.left && angle(this.enemy.p, this.pos) * RADIUS < this.foeRoom(this.enemy) * 0.8;
    const bodies = this.foeBodiesNow();
    if (!bodies.length) return false;
    if (this.stepAtT >= 0 && this.clock - this.stepAtT < 0.25 && this.stepAt.length === 4 && !this.boat) return touching(this.stepAt, bodies);
    const pc = this.chart.toChart(this.pos);
    return !!pc && touching([pc], bodies);
  }

  /**
   * Todd (2026-12-10): "The party keeps spinning around." Walking on past a group it will not fight
   * (or one that fled, or a chaser it outruns), the party keeps to its way and steps round the group
   * at a berth, on one side chosen once. It used to run straight away from an 'avoid' group ahead (an
   * about-face, then another back once the group counted as fled), and it laid the berth point off
   * its own current heading, so the point turned as the party turned (round and round, or back and
   * forth). Everything here is measured along and across the way on (`way`), never off the heading.
   * Null once the group is behind on the way or already clear of it: walk the way on.
   */
  private berth(e: Target, way: V3): V3 | null {
    // Decision log 2026-12-11 (Todd's party "walking, turning around and spinning" by a Rock Golem):
    // this used to be re-decided every frame against whatever the party was walking to, with nothing
    // kept, so a goal standing beside the group (a chest by it, the way on running past it) or a berth
    // point the party could not reach (in a lake, up a cliff) flipped the target between the berth
    // and the goal every second or two, for ever. Now a step-round is decided once, to a fixed point
    // it can walk to, and done once reached or timed out; with no room for one, the party walks on
    // (if it touches the group, they fight: Todd, "If they touch, they fight").
    if (e.berthDone) return null;
    const p = this.pos;
    if (e.berth) {
      const left = angle(p, e.berth.p) * RADIUS;
      if (left > 1 && this.clock < e.berth.until) return e.berth.p;
      e.berth = undefined; e.berthDone = true;
      this.decide('berth', `${e.name}: ${left <= 1 ? 'stepped round it' : 'step-round timed out'}, walk on`);
      return null;
    }
    if (angle(p, way) * RADIUS < 0.5) return null;
    const dir = bearingTo(p, way), r = rightOf(p, dir);
    const d: V3 = [e.p[0] - p[0], e.p[1] - p[1], e.p[2] - p[2]];
    const along = dot(d, dir) * RADIUS, lat = dot(d, r) * RADIUS;
    const room = (e.pick?.choice === 'avoid' && !e.left ? 4 : 2.6) + (e.group ? 0.8 : 0) + (e.look.size > 1 ? 0.6 : 0) + (e.berthWide ?? 0);
    if (along < -0.6 || along > 9) return null;          // behind on the way, or still far off
    if (!e.berthSide) {
      e.berthSide = lat > 0.15 ? -1 : lat < -0.15 ? 1 : (this.game.seed & 1 ? 1 : -1);
    }
    if (e.berthSide * -lat > room + 0.4) return null;   // already well clear on its side
    // The goal stands beside the group: no stepping round it and still getting there.
    if (angle(way, e.p) * RADIUS < room + 0.5) {
      e.berthDone = true;
      this.decide('berth', `${e.name}: the goal is beside it (${(angle(way, e.p) * RADIUS).toFixed(1)} tiles), no step-round`);
      return null;
    }
    // A point beside the group, `room` tiles across the way on the chosen side and a step past it;
    // the other side if that one cannot be walked to; neither: walk on.
    const stop = (q: V3) => this.chart.partyBlocked(q) || this.gated(q);
    for (const s of [e.berthSide, -e.berthSide as 1 | -1]) {
      const side = rightOf(e.p, dir).map(x => x * s) as V3;
      const q = walk(walk(e.p, side, room).p, tangent(e.p, dir), 1.5).p;
      const pc = this.walkChart.toChart(p), qc = this.walkChart.toChart(q);
      if (stop(q) || (pc && qc && !lineClear(this.waterNow().walk, PLAN_WIN, pc.x, pc.y, qc.x, qc.y, undefined, true))) continue;
      e.berthSide = s;
      const dist = angle(p, q) * RADIUS;
      e.berth = { p: q, until: this.clock + dist / SPEED * 2.5 + 3 };
      this.decide('berth', `${e.name} ${along.toFixed(1)} ahead, ${lat.toFixed(1)} across: step round on the ${s > 0 ? 'right' : 'left'} at ${room.toFixed(1)} tiles (${dist.toFixed(1)} to walk)`);
      return q;
    }
    e.berthDone = true;
    this.decide('berth', `${e.name}: no room to step round on either side, walk on`);
    return null;
  }

  /** [t399u] Whether the party should walk into this group: it chose to, or the group caught it. */
  private worthFighting(e: Target) { return !this.passingUp(e) || e.chase?.outcome === 'caught'; }

  /**
   * [t399u] Leave a group behind: a log line and a short lull before the next. Silent on screen
   * (Todd: "I didn't need to see 'ignored' every time I walk past an animal"): passing by is not
   * something the player did, so no bubble over the party.
   */
  private skipped(e: Target, text: 'ignored' | 'fled!') {
    const outcome = text === 'ignored' ? 'ignored' : 'fled';
    this.decide('skip', `${e.name}: ${outcome}${e.chase ? ' (outran it)' : ''}, left behind`);
    this.events.emit('encounter', {
      name: e.name, choice: e.pick?.choice ?? 'ignore', outcome,
      text: outcome === 'ignored' ? `Walked past ${e.name}.` : e.chase ? `Outran ${e.name}.` : `Gave ${e.name} a wide berth.`,
    });
    e.left = true;
  }

  /**
   * [groups] Fill `e.group` with `n` members led by `e`'s monster: about 55% share the leader's
   * kind (a pack), the rest are other locals of the same bestiary home (the blended biome's, the
   * sea's or the isle's), laid out on the battle stage by foe-group.ts. Stats stay level-based.
   */
  private rollGroup(e: Target, n: number, roll: number, home: number, sctx?: SpawnCtx) {
    // [t416u] Members are locals of the same home (monsters/species.ts): the biome's, the sea's or the isle's.
    const lead: MemberSpec = { look: e.look, name: e.name.replace(/^Great /, ''), side: 0, fwd: 0 };
    const members: MemberSpec[] = [lead];
    for (let k = 1; k < n; k++) {
      const r = hash(roll, k, 41);
      // Pack: the leader's kind (a Great leader's pack are ordinary-sized kin); else another local.
      const other = r % 100 < 55 ? null : memberOf(home, r >>> 8, r, sctx);
      members.push(other ? { ...other, side: 0, fwd: 0 } : { look: { ...e.look, size: 1, seed: r }, name: lead.name, side: 0, fwd: 0 });
    }
    const slots = layoutGroup(members);
    if (!slots) return;   // never happens (tests lay out every composition)
    members.forEach((m, j) => { m.side = slots[j].side; m.fwd = slots[j].fwd; });
    const same = members.every(m => m.look.archetype === e.look.archetype && m.look.size === e.look.size);
    e.group = members;
    e.name = same ? `${e.name} ×${n}` : `${e.name} group`;   // the fight pill lists who is in it (battleLabel)
  }

  /** [groups] A lair guardian's escorts (foe-group.ts guardianAdds, by the lair's level), or undefined alone. */
  private guardianGroup(look: MonsterLook, name: string, home: number, level: number, seed: number): MemberSpec[] | undefined {
    const adds = guardianAdds(Math.min(9, Math.floor(level)));
    if (!adds) return undefined;
    const members: MemberSpec[] = [{ look, name, side: 0, fwd: 0 }];
    for (let k = 1; k <= adds; k++) {
      const r = hash(this.game.seed, seed * 7 + k, 61);
      const m = memberOf(home, r, r);   // [t416u] the boss's own locals escort it
      if (m) members.push({ ...m, side: 0, fwd: 0 });
    }
    const slots = layoutGroup(members);
    if (!slots) return undefined;
    members.forEach((m, j) => { m.side = slots[j].side; m.fwd = slots[j].fwd; });
    return members;
  }

  private openSeaAt(p: V3) {
    return this.kindAt(p) === WaterKind.Ocean && this.chart.saltwater(p);
  }

  /** [variety] The spawn rules' view of a spawn at p (monsters/species.ts SpawnCtx): the hour, the water, the ground round it. */
  private spawnCtx(p: V3, sea: boolean, freshwater: boolean): SpawnCtx {
    const alt = sea ? 0 : Math.max(0, this.chart.altAt(p)) / ALT_MAX;
    return { night: isNight(this.light), sea, freshwater, near: nearKinds(this.chart.terrainCounts(p, NEAR_RADIUS)), alt };
  }

  /** Altitude/water species for a spawn at p, or { kind: 'biome' } for the regional roster. */
  private faunaAt(p: V3, roll: number, freshwater: boolean): FaunaPick {
    const alt = this.chart.altAt(p);
    if (alt < 0) return { kind: 'biome' };
    const w = this.chart.wetness(p);
    const r = (k: number) => hash(this.game.seed, roll, k) % 10000 / 10000;
    return pickFauna({ a: alt / ALT_MAX, snow: w.snow > 0.2, wet: w.wet, marsh: w.marsh, freshwater }, r(41), r(42), r(43));
  }

  private startBattle(foe: Target) {
    const g = this.game;
    this.decide('fight', `start: ${foe.name}${foe.group ? ` x${foe.group.length}` : ''}${foe.boss ? ' (boss)' : ''}${foe.chase ? ` (${foe.chase.ambush ? 'ambush' : 'caught'})` : ''}`);
    // Todd 2026-12-10: ordinary home foes fight on the hero-level scale (economy.combatLevel); bosses keep
    // their own calibration and rewards keep the raw level.
    const lvl = foe.boss ? foe.level ?? g.level : combatLevel(foe.level ?? g.level);
    // [groups] every member's HP (combat.groupHp: n^-0.35 each, the no-one-shot floor on the total)
    const specs: MemberSpec[] = foe.group ?? [{ look: foe.look, name: foe.name, side: 0.04, fwd: foeDistance({ foe }) }];
    const home = foe.boss ? 1 : homeHp(foe.level ?? g.level);
    const hps = groupHp(g, lvl, specs.map(m => m.look.size)).map(h => Math.ceil(h * home));
    const foes: Member[] = specs.map((m, j) => ({ ...m, hp: hps[j], max: hps[j] }));
    const max = hps.reduce((a, v) => a + v, 0);
    // The fight starts where the foes stand on the map (design §3.3): they ease from there to their spots.
    this.foeFrom = !this.inside && this.enemy === foe && this.foeMap.length === foes.length ? this.foeMap.slice() : null;
    this.battle = {
      foe, hp: max, max, elapsed: 0, foes, archetypes: foes.map(m => m.look.archetype),
      actions: [0, 0, 0, 0], swing: [9, 9, 9, 9], cast: [9, 9, 9, 9],
      floats: [], fx: [], flash: 0, done: 0, dealt: 0,
      round: 0, order: [], pos: 0, pause: 0.35, sim: 0, roundSim: roundSim(g, max, foe.boss, BOSS_TIME, foes.length), wipe: 0,
      bossTurn: 0, bossLast: null, enraged: false,
    };
    // [jobs]
    this.jobs.begin(this.game, {
      boss: !!foe.boss, guardian: !!foe.guardian, size: foe.look.size, level: lvl, seed: foe.look.seed,
      family: foe.look.special ?? ARCHETYPES[foe.look.archetype] ?? 'Beast', biome: familyOf(this.palette), atSea: this.boat,
    });
    setHeroStates(this.jobs.down, this.jobs.airborne, this.jobs.hp);
    if (this.partyLv > 0 && !this.inside) this.battle.pause = Math.max(this.battle.pause, lanternDownTime());   // after dark: lanterns down, shields out first
    if (foe.boss) this.signals.music('battle');
    this.metMonsters(foes);
    tele.battleStart(g, this, foe, lvl, !!foe.chase?.ambush);   // [analytics]
  }

  /** [t416u] Bestiary: every species in this fight is met (first time: the "New monster!" banner; a page or the book may complete). */
  private metMonsters(foes: readonly MemberSpec[]) {
    const ids = [...new Set(foes.map(m => m.look.species).filter((id): id is string => !!id))];
    for (const id of ids) {
      const r = seeMonster(this.game, id);
      if (r) this.events.emit('monster_seen', { id, name: r.species.name, home: r.species.home, rank: r.species.rank, first: r.first, page: r.page, book: r.book });
    }
  }

  /**
   * FF-style rounds (fix-gold-hud, design/06 and /08) on Big World's balance (design §4.5): every
   * round all standing actors (four heroes, then each foe as actor 4 + j) act once, fastest first;
   * one action resolves, party.ts animates it, and the next waits for it (turnsBusy). A round
   * stands for `roundSim` sim seconds of the old continuous fight, so heroes deal their DPS share
   * of it (through the job AI), each foe turn drains the shared HP pool g.hp by economy.livePain, the jobs
   * damage clamp and the status timers count sim seconds, and kill / XP / gold pacing is unchanged.
   */
  private fight(dt: number) {
    const g = this.game;
    const b = this.battle!;
    const jb = this.jobs;
    b.elapsed += dt;
    stepTurns(b, dt, this.signals.sound);
    b.flash = 0;   // no white flash on hits: recoil and sparks instead (party.ts)
    for (let i = 0; i < 4; i++) { b.swing[i] += dt; b.cast[i] += dt; }
    if (b.wipe > 0) {
      if (turnsBusy(b)) return;  // let the knockout blow land first
      b.wipe -= dt;
      if (b.wipe <= 0) this.wipe();
      return;
    }
    if (b.done) {
      if (turnsBusy(b)) return;  // let the last queued turns play out before the payout
      b.done -= dt;
      if (b.done <= 0) this.finish(true);
      return;
    }
    // One action at a time: wait for party.ts to finish animating the last one.
    if (turnsBusy(b)) return;
    if (b.pause > 0) { b.pause -= dt; return; }
    const lvl = b.foe.level ?? g.level;
    if (b.pos >= b.order.length) {
      if (b.round > 0) {
        b.sim += b.roundSim;
        jb.step(b.roundSim);   // [jobs] haste / slow / songs last by sim time
        // [jobs] support-heavy parties still kill on 1.0 pace: chip damage up to the floor, on the
        // weakest standing foe (its bar and knockout follow on screen).
        const lag = Math.max(...g.heroes.map((_, i) => interval(g, i)));
        const chip = Math.min(b.hp, topUp(b.dealt, partyDps(g), b.sim, lag));
        if (chip > 0) this.chipFoes(chip);
        if (b.hp <= 0) { this.won(b); return; }
        if (b.foe.boss ? b.round >= BOSS_ROUNDS : b.sim >= FIGHT_LIMIT) { this.finish(false); return; }
      }
      b.round++;
      jb.newRound();   // [ai] heal reservations and "has acted" reset each round
      turnOrder(g, b.archetypes, Math.min(9, lvl), b.foe.boss, b.order);
      // [t399u] Ambushed: the monsters strike first in round one.
      if (b.round === 1 && b.ambush) b.order.sort((x, y) => (y >= 4 ? 1 : 0) - (x >= 4 ? 1 : 0));
      b.pos = 0;
      if (b.round > 1) { b.pause = roundPause(); return; }
    }
    const actor = b.order[b.pos++];
    if (actor < 4) {
      if (this.heroAction(actor)) { this.finish(false, 'fled'); return; }
    } else this.foeAction(actor - 4);
    // The pool mirrors the heroes (downed heroes count 0), so the HUD bar and after-fight HP match
    // what happened. Defeat is every hero down, nothing else: the pool used to drain by the full
    // hit (overkill included) and hit 0 with heroes still standing (Todd: Cinder Drake, 2 of 4 down).
    jb.store(g);   // 2026-12-11: each hero's HP and KO (vitals.ts), the pool mirrored from them
    if (b.hp <= 0) this.won(b);
    else if (jb.wiped()) b.wipe = 1.2;
  }

  /** The last foe fell: a short beat (longer for bosses), then the payout. */
  private won(b: Battle) {
    b.done = b.foe.boss ? VICTORY_BEAT : 0.45 + (this.partyLv > 0 && !this.inside ? lanternUpTime() : 0);   // after dark: time to pick the lanterns up
    if (b.foe.boss) this.signals.sound('victory');
  }

  /**
   * Hero i's action this round: the job AI picks it (jobs.act), sized to one round of the hero's
   * DPS; pickTarget() names the foe and spells / sweeping skills splash onto neighbours. The jobs
   * clamp caps the HP actually removed (target + splash), so a group never double-counts.
   * Returns true when the hero led the party away (Thief Flee).
   */
  private heroAction(i: number): boolean {
    const g = this.game;
    const b = this.battle!;
    const jb = this.jobs;
    const lvl = b.foe.level ?? g.level;
    b.actions[i]++;
    const h = g.heroes[i];
    const known = spells(h);
    const special = known.length && b.actions[i] % 4 === 0 ? known[known.length - 1] : null;
    const crit = hash(g.seed, b.actions[i] * 7 + i, b.round * 5 + this.spawnCount) % 10 === 0;
    const roll = 0.9 + (hash(i, b.actions[i], 5) % 21) / 100;
    // One round of this hero's attacks (combat.heroActionDamage): attack x roundSim / interval.
    const atk = attack(g, i) * b.roundSim * jb.speed() / interval(g, i);
    const lead = this.firstStanding();
    const m = b.foes[lead];   // [steal] the thief robs the foe in front: its own level, size and HP
    const r = jb.act(g, i, { atk, crit, roll, special, foeGold: stealGold(g, lvl, m?.look.size ?? b.foe.look.size) * landGoldShare(g), foeHp: m?.hp,
      foeIndex: lead, foeLevel: lvl, foeMemberHpFrac: m ? m.hp / Math.max(1, m.max) : b.hp / b.max }, b.hp / b.max);
    if (r.skip) return false;
    if (r.gold) earnGold(g, r.gold, 'steal');
    // [jobs] heals and life costs land on the heroes; fight() syncs the pool g.hp from them.
    const physical = !r.spell;   // [jobs] only spells are cast; weapon skills, songs and stances swing
    const heals = r.heals.map(x => ({ target: x.target, amount: Math.round(x.amount * heroHp(g, x.target)) }));
    const applied = this.applied.fill(0), splash = this.splash.fill(0);
    let t = lead, dmg = 0;
    if (!r.support && r.dmg > 0) {
      // [jobs] balance clamp on the whole group: the blow and its splash share one budget of
      // DEALT_MAX x partyDps x sim seconds (through the end of this round).
      const now = b.sim + b.roundSim, dps = partyDps(g);
      dmg = clampHit(r.dmg, b.dealt, dps, now);
      t = this.pickTarget(i, dmg);
      if (t < 0) return false;
      applied[t] = this.damageFoe(t, dmg);
      b.dealt += applied[t];
      // Spells and sweeping skills catch neighbours of the target too (a group fight's AoE):
      // magic hits the two nearest others for half, ground-shakers (earth) two for 35%, blade
      // sweeps (slash) one for 40%. Overkill is wasted, never carried over.
      const el = r.element;
      if (r.name && el && b.foes.length > 1) {
        const magic = isMagic(el), k = magic ? 0.5 : el === 'earth' ? 0.35 : 0.4;
        for (const o of this.nearestFoes(t, magic || el === 'earth' ? 2 : 1)) {
          const room = Math.floor(dealtCap(dps, now) - b.dealt);
          if (room <= 0) break;
          splash[o] = Math.max(1, Math.min(room, Math.round(dmg * k)));
          applied[o] = this.damageFoe(o, splash[o]);
          b.dealt += applied[o];
        }
      }
    }
    if (r.spell) b.cast[i] = 0;
    else b.swing[i] = 0;
    queueTurn(b, i, dmg, crit && !r.support, r.name, r.element, Math.max(0, t), splash, applied,
      { support: r.support, weak: r.weak, gold: r.gold, steal: r.steal, physical, vfx: r.vfx, heals,
        aura: r.choice === 'protect' ? 'shield' : r.choice === 'cover' ? 'cover' : undefined, auraOn: r.coverTarget });
    return r.flee;
  }
  private readonly applied = new Float64Array(6);
  private readonly splash = new Float64Array(6);

  /** Take up to `dmg` HP from foe j (and the group total); returns what it actually lost. */
  private damageFoe(j: number, dmg: number) {
    const b = this.battle!, m = b.foes[j];
    const lost = Math.min(dmg, Math.max(0, m.hp));
    m.hp -= lost;
    b.hp = Math.max(0, b.hp - lost);
    return lost;
  }

  /** [jobs] floor top-up: off the weakest standing foes first. */
  private chipFoes(chip: number) {
    const b = this.battle!;
    while (chip > 0 && b.hp > 0) {
      let w = -1;
      for (let j = 0; j < b.foes.length; j++) if (b.foes[j].hp > 0 && (w < 0 || b.foes[j].hp < b.foes[w].hp)) w = j;
      if (w < 0) break;
      const lost = this.damageFoe(w, chip);
      b.dealt += lost;
      chip -= lost;
    }
  }

  private firstStanding() {
    const b = this.battle!;
    for (let j = 0; j < b.foes.length; j++) if (b.foes[j].hp > 0) return j;
    return 0;
  }

  /**
   * Hero i's target: a foe this blow finishes (the toughest such, so nothing is wasted), else
   * the weakest standing foe (focus fire thins a group fastest), ties going to the foe nearest
   * the hero's side of the line, so the party spreads out on a fresh group.
   */
  private pickTarget(i: number, dmg: number) {
    const b = this.battle!;
    const heroSide = b.foes.length > 1 ? HERO_LINE[i].side : 0;
    let kill = -1, weak = -1;
    for (let j = 0; j < b.foes.length; j++) {
      const m = b.foes[j];
      if (m.hp <= 0) continue;
      if (m.hp <= dmg) { if (kill < 0 || m.hp > b.foes[kill].hp) kill = j; continue; }
      if (weak < 0) { weak = j; continue; }
      const w = b.foes[weak], fw = w.hp / w.max, fm = m.hp / m.max;
      if (fm < fw - 0.02 || (Math.abs(fm - fw) <= 0.02 && Math.abs(m.side - heroSide) < Math.abs(w.side - heroSide))) weak = j;
    }
    return kill >= 0 ? kill : weak;
  }

  /** The `count` standing foes nearest foe t (by battle spot), for splash damage. */
  private nearestFoes(t: number, count: number) {
    const b = this.battle!, at = b.foes[t], out: number[] = [];
    const d = (m: Member) => Math.hypot(m.side - at.side, (m.fwd - at.fwd) * 0.6);
    for (let n = 0; n < count; n++) {
      let best = -1;
      for (let j = 0; j < b.foes.length; j++) {
        if (j === t || b.foes[j].hp <= 0 || out.includes(j)) continue;
        if (best < 0 || d(b.foes[j]) < d(b.foes[best])) best = j;
      }
      if (best < 0) break;
      out.push(best);
    }
    return out;
  }

  /**
   * Foe j's turn (economy.livePain: attack vs the party's armor, ratio damage; fight() syncs the pool g.hp)
   * (group members at combat.groupHitScale, a guardian's escorts at ADD_HIT; Ward / Drag scale it,
   * never below the jobs floor), and the job layer lands it on one hero (per-hero HP, Cover, KO).
   */
  private foeAction(j: number) {
    const g = this.game;
    const b = this.battle!;
    const jb = this.jobs;
    const m = b.foes[j];
    if (!m || m.hp <= 0) return;   // knocked out: its turn is skipped
    const raw = b.foe.level ?? g.level, lvl = b.foe.boss ? raw : combatLevel(raw);
    const guardian = b.foe.boss && j === 0;
    const scale = b.foe.boss ? (guardian ? 1 : ADD_HIT) : groupHitScale(b.foes.length);
    // Ordinary foes hit harder (economy.normalPain, Todd 2026-12-10); bosses keep their own calibration.
    let pain = livePain(g, lvl, m.look.size) * scale * painScaleClamped(jb.painScale()) * (b.foe.boss ? 1 : normalPain(raw)) * (this.wildFight(b) ? wildPain(homeShare(raw)) : !b.foe.boss && b.foe.interior && b.foes.length > 1 ? packPain(partyPower(g) - raw, homeShare(raw)) : 1);
    // No one-shot from full HP unless the party is far underpowered (economy.ONE_SHOT_RATIO).
    const cap = powerRatio(partyPower(g), lvl) >= ONE_SHOT_RATIO ? ONE_SHOT_CAP : 1;
    if (guardian) {
      // Bosses: variety, not raw damage (combat.bossMove). Phase 2 below half HP.
      if (!b.enraged && m.hp < m.max * 0.5) {
        b.enraged = true;
        this.signals.toast({ title: `${m.name} is enraged!`, detail: 'Its attacks quicken and hit harder.', tone: 'boss' });
      }
      const move = bossMove(b.bossTurn++, b.bossLast, b.enraged);
      b.bossLast = move;
      jb.telegraph = move === 'windup';   // [ai] healers / Cover / Protect brace for the blow
      if (b.enraged && move !== 'big') pain *= BOSS_ENRAGE;
      if (move === 'windup') {
        // Telegraphed a turn ahead: the HUD label reads "<boss> gathers power!" until the blow.
        this.heroFloats.push({ text: 'Gathering power…', color: '#ffb36b', age: 0, x: 0, y: -10 });
        this.signals.sound('spell');
        return;
      }
      if (move === 'aoe') {
        const each = pain * BOSS_AOE;
        const hits = jb.foeTurnAll(g, each, cap);
        for (const hit of hits) {
          queueFoeTurn(b, hit.target, Math.max(1, Math.round(hit.frac * heroHp(g, hit.target))), hit.frac, 1,
            foeStyle(m.look.archetype, true), 'Sweep', m.look.hue, j, { blocked: hit.blocked, covered: false });
        }
        return;
      }
      if (move === 'big') pain *= BOSS_BIG;
      const hit = jb.foeTurn(g, pain, cap);
      if (!hit) return;
      const blows = move === 'big' ? 1 : 2 + (hash(g.seed, b.round * 31 + j, m.look.seed) >>> 8) % 2;
      const per = hit.frac / blows;
      queueFoeTurn(b, hit.target, Math.max(1, Math.round(per * heroHp(g, hit.target))), per, blows,
        foeStyle(m.look.archetype, true), move === 'big' ? 'Crushing Blow' : attackName(m.look.archetype, true), m.look.hue, j,
        { blocked: hit.blocked, covered: hit.covered });
      return;
    }
    const hit = jb.foeTurn(g, pain, cap);
    if (!hit) return;
    queueFoeTurn(b, hit.target, Math.max(1, Math.round(hit.frac * heroHp(g, hit.target))), hit.frac, 1,
      foeStyle(m.look.archetype, false), speciesById(m.look.species)?.attack ?? attackName(m.look.archetype, false), m.look.hue, j,
      { blocked: hit.blocked, covered: hit.covered });
  }

  /** [fight-pace] A wild fight on the road (not a dungeon, a guardian or anything boss-sized, or a swat in passing). */
  private wildFight(b: Battle) { return !b.foe.boss && b.foe.look.size < 3 && !b.foe.interior && !b.swat && !gentleFight(this.game.totalKills); }

  private finish(won: boolean, why?: 'fled' | 'wiped') {
    const g = this.game;
    const b = this.battle!;
    tele.battleEnd(this, b, won, why);   // [analytics]
    this.decide('fight', `${b.foe.name}: ${won ? 'won' : why ?? 'lost'} after ${b.elapsed.toFixed(0)} s`);
    this.battle = null;
    this.jobs.end(g); // [jobs] each hero's HP and KO carry on past the fight (vitals.ts: the KO'd stay down)
    const size = b.foe.look.size, sizes = b.foes.map(m => m.look.size), n = b.foes.length;
    const lvl = b.foe.level ?? g.level;
    if (b.foe.guardian) { this.finishGuardian(b, won); return; }
    if (!won && b.foe.interior && this.inside) {
      const s = this.inside;
      if (b.foe.interior === 'boss') {
        s.atBoss = true; s.bossWait = 0; s.bossLost = true;
        this.signals.music('overworld');
        this.signals.toast({ title: 'The party retreated', detail: `The ${b.foe.name} holds its ground. Grow stronger, then tap to face it again.`, tone: 'boss' });
      } else {
        this.leaveInterior({ title: 'The party retreats', detail: `The ${b.foe.name} is too strong. Level up and come back; progress is kept.`, tone: 'boss' });
      }
      this.signals.save();
      return;
    }
    if (!won && !b.foe.boss) {
      this.quiet('fight');
      this.signals.toast(why === 'fled'
        ? { title: 'The party slips away', detail: `Your thief led everyone clear of the ${b.foe.name}. Level up or steer for safer lands.`, tone: 'boss' }
        : why === 'wiped'
          ? { title: 'The party falls back', detail: `The ${b.foe.name} knocked out every hero. They regroup at camp; heal, level up, or steer for safer lands.`, tone: 'boss' }
          : { title: 'The party retreats', detail: `The ${b.foe.name} is too strong here. Steer for safer lands, or level up.`, tone: 'boss' });
      this.avoidDanger(true);
      return;
    }
    if (!won) return;
    if (!b.swat && (!this.inside || this.inside.squad)) this.victoryT = 0.7;
    // Every member counts as a kill (quests, achievements); the battle counts once for renown.
    for (const m of b.foes) {
      const type = m.look.special ?? ARCHETYPES[m.look.archetype] ?? 'Beast';
      const tier = Math.floor(lvl);
      this.events.emit('kill', { monsterType: type, regionId: this.region, dangerTier: tier, atSea: this.shipAfloat, size: m.look.size, species: m.look.species });
      if (m.look.species) winMonster(g, m.look.species);
      if (this.shipAfloat && speciesById(m.look.species)?.home === HOME.Sea) this.events.emit('sea_monster_killed', { monsterType: type, regionId: this.region, dangerTier: tier });
    }
    // [groups] the whole group pays out (combat.groupReward): every member's XP at its group share (no gold: t423u).
    // 2026-12-10: a fight pays 1-2 minutes of the current idle rate (combat.fightXp); t378u: Haste doubles it.
    // t423u (Todd): kills give experience only; gold comes from chests, quests and bosses.
    // Town life: well rested at an inn (town-life.ts restMult): a little more for a while.
    // Todd 2026-12-11 (no level cap): the share is paid exactly (earnXpFrac), so a trickle in nearly outgrown lands adds up.
    // lookout.ts: a new party's first fights pay extra (they replace the start-area guardian's XP).
    // 2026-12-11 (FF rules): KO'd heroes earn no XP. Todd 2026-12-27: the whole amount is divided among those still standing.
    // [fight-pace] Wild fights are far fewer, so each pays more (never more than a one-off reward may).
    const wild = this.wildFight(b), base = fightXpExact(g, lvl, sizes);
    const fightPay = wild ? Math.max(base, Math.min(base * WILD_XP, capOneOff(g, base * WILD_XP))) : base;
    const xp = earnXpFrac(g, fightPay * hasteMult(g, Date.now()) * firstFightXp(g.totalKills) * restMult(g.world?.rested, Date.now()), 'battle', livingOf(g));
    if (recordKill(g, lvl, n)) {
      this.signals.toast({ title: 'Tougher foes beaten!', detail: `Gear can now be upgraded to Lv ${gearCap(g)}.`, tone: 'level' });
    } else if (!b.swat && weakFoesHint(g, this.clock, this.weakHintAt)) {
      // Outgrown lands: now and then (not every fight) a gentle nudge onward, never a cap.
      this.weakHintAt = this.clock;
      this.signals.toast({ ...WEAK_FOES_HINT, tone: 'region' });
    }
    // Foes far below the party pay nothing: a short grey line instead of "+0 XP".
    this.rewardFloats.push({ text: xpFloatText(g, xp, format), color: xp > 0 ? '#9ff0c8' : '#b8b8c8', age: 0, x: 0, y: 0 });
    if (xp > 0) this.signals.sound('xp');
    if (!b.swat) this.quiet('fight');   // (a swat sets its own)
    const by = n > 1 ? `the ${b.foes[0].name}'s group` : `the ${b.foe.name}`;
    if (b.foe.interior && this.inside) {
      this.interiorWon(b, lvl);
    } else if (b.foe.rare) {
      this.rareBounty(b.foe);
      this.dropLoot(Math.max(1, tierCap(lvl)), 'Treasure of the ' + b.foes[0].name, null, undefined, true);
    } else if (hash(g.seed, g.totalKills, 77) % 1000 < 10 * (0.75 + 0.5 * perk(g, 2)) * (1 + 0.25 * (n - 1)) * (wild ? WILD_LOOT : 1)) {
      // FF pacing: found gear is rare (0.75% a battle, +0.5% per loot perk); the Armory is the main source.
      // A bigger group is likelier to drop something (+25% per extra member).
      this.dropLoot(lootTier(lvl, hash(g.seed, g.totalKills, 3)), `Dropped by ${by}`);
    }
    this.signals.save();
  }

  private finishGuardian(b: Battle, won: boolean) {
    const g = this.game;
    const id = b.foe.guardian!;
    this.signals.music('overworld');
    if (!won) {
      this.events.emit('retreat', { id });
      this.lairBlock.set(id, this.clock + 60);
      this.signals.toast({ title: 'The party retreated', detail: `The ${b.foe.name} holds its ground. Guardians are optional; grow stronger and come back.`, tone: 'boss' });
      this.signals.save();
      return;
    }
    const r = rates(g);
    const xp = Math.round(xpMinutes(g, XP_MINUTES.guardian) * xpGap(g, b.foe.level ?? g.level)), gold = Math.ceil(r.gold * 600);
    earnXp(g, xp, 'guardian', livingOf(g)); earnGold(g, gold, 'guardian');
    this.explorer.mark(id, Date.now());
    this.rewardFloats.push({ text: xpFloatText(g, xp, format), color: xp > 0 ? '#9ff0c8' : '#b8b8c8', age: 0, x: 0, y: 0 }, { text: `+${format(gold)} G`, color: '#ffd76a', age: -0.15, x: 0, y: 9 });
    this.signals.toast({ title: `${b.foe.name} defeated!`, detail: `Guardian reward: +${format(xp)} XP, +${format(gold)} gold`, tone: 'region' });
    this.dropLoot(Math.max(1, tierCap((b.foe.level ?? g.level))), `Guarded by the ${b.foe.name}`, null, undefined, true);
    recordKill(g, b.foe.level ?? g.level, b.foes.length);
    for (const m of b.foes) if (m.look.species) winMonster(g, m.look.species);   // [t416u]
    const lair = this.walkChart.pois.find(q => q.id === id);
    const regionId = lair?.region ?? this.region;
    this.events.emit('boss_defeated', { id, name: b.foe.name, regionId, sea: !!this.planet.regions[regionId]?.sea, level: b.foe.level ?? g.level });
    this.signals.save();
  }

  /**
   * Found gear (battle drops, guardian hoards, dungeon treasure, chests): granted at once, then
   * shown as a treasure reveal (treasure.ts): the chest pops at `at` (default: at the party), the
   * prize rises with its procedural name (sprite-forge) and flies to the Heroes tab or gold counter.
   */
  private dropLoot(tier: number, source: string, at: V3 | null = null, chestTier = tier, fromChest = false) {
    const g = this.game;
    const slot = hash(g.seed, g.chests * 13 + g.totalKills, 11) % 12;
    const before = { ...g.gear[slot] };
    const r = loot(g, slot, tier);
    tele.itemFound(g, slot, tier, r, source);   // [analytics]
    // Todd (2026-12-11): an item no better than what that hero has (worn or waiting on the Heroes screen) is sold
    // on the spot (economy.ts loot()). That is not news: no card, no banner, no "sold" text. A container
    // or prize seen opened or won (fromChest) still opens and shows its gold like any gold chest, never
    // onto nothing (Todd 2026-12-28); a random battle drop just ticks the gold counter.
    if (r.gold > 0) {
      if (fromChest) this.reveal({ tier: chestTier, chestTier, reward: { kind: 'gold', text: `+${format(r.gold)} gold` }, to: 'gold', p: at }, r.gold);
      else this.signals.collected?.('gold');
      return;
    }
    const row = r.equipped ? g.gear[slot] : { ...before, tier };
    const name = generate(`${g.seed}:${slot}`, gearType(g, slot), gearLevel(row), row.tier).name;
    const rarity = rarityOf(tier).name;
    const who = heroNames[Math.floor(slot / 3)];
    const note = r.stashed ? `${rarity} · ${who}: equip in Heroes` : `${rarity} · equipped on ${who}`;
    // The reveal's banner replaces the old toast. Its note line must fit the 176 px ribbon (about 40
    // characters at 7 px), so the source ("Dropped by ...") shows only when it fits.
    const full = `${note} · ${source}`;
    // t393u: the big reveal card (stats against what the hero wears now: before.tier).
    const outcome = r.stashed ? 'New gear! Equip it in Heroes' : `Equipped on ${who}`;
    const card = itemCard(g, slot, tier, name, outcome, before.tier);
    this.reveal({ tier, chestTier, reward: { kind: 'item', icon: item(g, slot, row, false), name, note: full.length <= 40 ? full : note }, to: 'gear', p: at, card });
  }

  /** t423u: about one chest in eight (economy.GEM_CHEST_CHANCE) also holds a Purple Gem (a sparkle and a callout). */
  private gemChest() {
    const g = this.game;
    if (hash(g.seed, g.chests, 71) % 10_000 >= GEM_CHEST_CHANCE * 10_000) return;
    earnGems(g, 1, 'chest');
    this.rewardFloats.push({ text: '+1 Purple Gem', color: '#d8a8ff', age: -0.35, x: 0, y: 18 });
    this.signals.sound('chest');
    this.signals.toast({ title: 'A Purple Gem!', detail: 'Tucked in the bottom of the chest, sparkling. Gems open warps on the Map.', tone: 'loot' });
  }

  /**
   * Chest picked up on the overworld: grant the reward (same rolls as before), save, then reveal it. A site's
   * chest (chestSites.ts) holds `site.rich` times the gold and stays empty for a while (g.world.siteChests).
   */
  private openChest(tier: number, at: V3 | null = null, site?: ChestSite) {
    const g = this.game;
    g.chests++;
    if (site && g.world) markSiteOpened(g.world, site.id, Date.now());
    if (at) recordOpenChest(g, at, tier);   // Todd: an opened chest stays where it was, open and empty
    // 1 chest in 12 holds gear (FF pacing); a site's chest 1 in SITE_GEAR (there are fewer of them, 2026-12-13).
    if (g.chests === 1 || hash(g.seed, g.chests, 5) % (site ? SITE_GEAR : 12) === 0) {
      this.dropLoot(Math.max(tier, g.chests === 1 ? 2 : 1), 'From a treasure chest', at, tier, true);
      tele.chest(g, 'item', 0, 'overworld', tier);   // [analytics]
    } else {
      // No XP in chests (Todd, 2026-12-10): more gold instead (CHEST_GOLD_BONUS).
      const gold = liveGold(g, chestGold(g, CHEST_GOLD_BONUS * (site?.rich ?? 1)));
      earnGold(g, gold, 'chest');
      this.reveal({ tier, chestTier: tier, reward: { kind: 'gold', text: `+${format(gold)} gold` }, to: 'gold', p: at }, gold);
      const gems0 = g.gems?.n ?? 0;
      this.gemChest();
      tele.chest(g, (g.gems?.n ?? 0) > gems0 ? 'gold_gem' : 'gold', gold, 'overworld');   // [analytics]
    }
    this.signals.save();
  }

  /**
   * Queue a treasure reveal (presentation only: the reward is already granted and saved).
   * `gold`: the amount it adds, held off the HUD number until its coins land (signals.hold).
   */
  private reveal(r: { tier: number; chestTier: number; reward: TreasureReward; to: 'gear' | 'gold'; p: V3 | null; card?: ItemCard }, gold = 0) {
    const held = gold > 0 ? this.signals.hold?.('gold', gold) ?? 0 : 0;
    this.revealQueue.push({ ...r, held });
    if (!this.opening) this.nextReveal_();
  }

  /** Start the next queued reveal, or clear the opening when none is left. */
  private nextReveal_() {
    const r = this.revealQueue.shift();
    this.revealHeld = 0;
    if (!r) { this.opening = null; return; }
    this.opening = { p: r.p, tier: r.chestTier };
    const held = r.held ?? 0;
    this.revealHeld = held;
    if (held) this.signals.touchHold?.(held);
    this.treasureReveal.start({
      tier: r.tier, chestTier: r.chestTier, reward: r.reward, sound: this.signals.sound,
      target: () => this.signals.anchor?.(r.to) ?? null,
      onDone: () => { this.revealHeld = 0; this.signals.collected?.(r.to, held || undefined); },
      ...(r.card && this.signals.itemCard ? { card: true, onPrize: () => this.signals.itemCard?.(r.card!) } : {}),
    });
  }

  /**
   * Overworld view (design §8, rev 3): top-down 3/4 like classic JRPG overworlds. The ground is an
   * orthographic map of the chart around the party; trees, peaks, places, foes and heroes stand up
   * as sprites sorted by screen row. The camera's "up" is parallel-transported with the party, so
   * the map never spins when the party turns.
   */
  draw() {
    setMiniStage(null);   // even when the last frame threw halfway through a miniature fight
    this.flyToLog();
    if (this.inside) this.drawInside(); else this.drawWorld();
    const d = this.dissolve;
    if (d) {
      const k = clamp(1 - d.t / DISSOLVE, 0, 1);
      this.ctx.globalAlpha = k * k * (3 - 2 * k);
      this.ctx.drawImage(d.img, 0, 0, W, H);
      this.ctx.globalAlpha = 1;
    }
  }

  /** Freeze the current frame so the next view dissolves out of it. */
  private snapshot() {
    const src = this.ctx.canvas;
    const img = this.dissolve?.img ?? document.createElement('canvas');
    img.width = src.width; img.height = src.height;
    img.getContext('2d')!.drawImage(src, 0, 0);
    this.dissolve = { img, t: 0 };
  }

  /** 0..1 how far above the land the view is (scout camera or airship): high up, nights are moonlit (sky.ts moonlight). */
  private get highUp() { return this.inside ? 0 : clamp(Math.max(this.scout.level, this.flight?.alt ?? 0), 0, 1); }

  /** Day/night from the device clock and the seeded regional weather (t389u); cheap, once a frame. */
  private updateSky(dt: number, alt: number) {
    const now = Date.now();
    if (now - this.skyAt > 1000) {
      this.skyAt = now;
      const forced = this.forced = readForced();
      const d = new Date(now);
      this.light = forced.hour !== undefined ? dayLight(forced.hour, dayOfYear(d)) : dayLightNow(d);
      this.sun = sunPosition(this.light.hour, dayOfYear(d));
      this.moon = forced.moon ?? moonPhase(now);
      const { clientWidth: cw, clientHeight: ch } = this.ctx.canvas;
      this.round = cw && ch ? clamp((ch / H) / (cw / W), 0.5, 2) : 1;
    }
    this.weather.update(dt, { seed: this.game.seed, region: Math.max(0, this.region), palette: this.palette, alt, ms: now, forced: this.forced });
    const indoors = !!this.inside && this.inside.plan.kind !== 'town';
    this.skyTint = indoors ? [255, 255, 255] : sceneTint(this.light, this.weather.cloud, this.highUp);
  }

  /** What the rain audio needs this frame (audio.ts setWeatherAudio). */
  get weatherAudio() {
    const w = this.weather, indoors = !!this.inside && this.inside.plan.kind !== 'town';
    return { precip: w.precip, wet: indoors ? 0 : w.wet, storm: w.storm, bolts: w.bolts, sinceRain: w.sinceRain, rainTheme: w.rainTheme,
      inTown: this.inTown || this.inside?.plan.kind === 'town', night: this.light.night };
  }

  /** Rain or snow over the view, then lightning (screen space; call before the light pass). */
  private drawPrecip(dt: number) {
    const w = this.weather;
    // Turn right and the rain slides left, like the land and the sky behind it.
    const turn = -(this.skyYaw - this.precipTurn) * 60;
    this.precipTurn = this.skyYaw;
    this.precip.draw(this.ctx, dt, w.precip, w.wet, w.storm ? 70 : 18, Math.abs(turn) < 40 ? turn : 0);
  }

  private hiLayers: ({ c: HTMLCanvasElement; img: ImageData } | null)[] = [null, null];
  /** Blit the written box of one of the ground's hi-res layers (ground3d.ts nearStructs) over the canvas, 1:1 with its backing pixels. */
  private blitHi(which: number, px: Uint32Array, b: { x0: number; y0: number; x1: number; y1: number }, alpha: number) {
    if (b.x1 <= b.x0 || b.y1 <= b.y0) return;
    let l = this.hiLayers[which];
    if (!l) {
      const c = document.createElement('canvas');
      c.width = HW; c.height = HH;
      l = this.hiLayers[which] = { c, img: new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer), HW, HH) };
    }
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    l.c.getContext('2d')!.putImageData(l.img, 0, 0, b.x0, b.y0, w, h);
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(l.c, b.x0, b.y0, w, h, b.x0 / HI_Q, b.y0 / HI_Q, w / HI_Q, h / HI_Q);
    this.ctx.globalAlpha = 1;
  }
  private glowCanvas: HTMLCanvasElement | null = null;
  private glowImg: ImageData | null = null;
  /** Where the airship was drawn this frame (the canvas's transform), null on the ground. */
  private shipAt: DOMMatrix | null = null;
  /**
   * Lava fields (2026-12-12): the night tint dims everything, but lava and its banks give off
   * light. Their pixels (Ground3D.emit) are added back over the tint, so lava glows in the dark and
   * lights whatever stands in front of it. Nothing to do by day or with no lava in view.
   */
  private drawLavaGlow() {
    const g3 = this.g3, a = Math.max(this.light.night, this.light.warm * 0.5) * (1 - this.stageK);
    if (g3.emitN === 0 || a < 0.04) return;
    if (!this.glowCanvas) {
      this.glowCanvas = document.createElement('canvas');
      this.glowCanvas.width = W; this.glowCanvas.height = H;
      this.glowImg = this.glowCanvas.getContext('2d')!.createImageData(W, H);
    }
    const out = new Uint32Array(this.glowImg!.data.buffer), src = g3.px, e = g3.emit;
    for (let k = 0; k < out.length; k++) {
      const m = e[k];
      if (!m) { out[k] = 0; continue; }
      const c = src[k], s = m / 255;
      out[k] = (255 << 24 | ((c >>> 16 & 255) * s) << 16 | ((c >>> 8 & 255) * s) << 8 | (c & 255) * s) >>> 0;
    }
    const glow = this.glowCanvas.getContext('2d')!;
    glow.putImageData(this.glowImg!, 0, 0);
    // The lava is far below the airship: its glow is seen past the ship, never through its hull and crew.
    const m = this.flight && this.shipAt, scene = this.deck;
    if (m && scene) {
      glow.save();
      glow.setTransform(m.a / BASE, m.b / BASE, m.c / BASE, m.d / BASE, m.e / BASE, m.f / BASE);
      glow.globalCompositeOperation = 'destination-out';
      quietly(() => drawDeck(glow, scene));
      glow.restore();
    }
    this.shipAt = null;   // set again when the ship is next drawn
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, a) * 0.85;
    ctx.drawImage(this.glowCanvas, 0, 0);
    ctx.restore();
  }

  /** Sparks rising off lava (screen space, short-lived): spawned on glowing pixels of the ground. */
  private embers: { x: number; y: number; vx: number; vy: number; t: number; life: number }[] = [];
  private drawEmbers(dt: number, battle: boolean) {
    const g3 = this.g3, e = g3.emit;
    if (g3.emitN > 0 && !battle && this.embers.length < 48) {
      for (let k = 0; k < 4; k++) {
        const i = (Math.random() * W * H) | 0;
        if (e[i] > 170 && this.camera.f / depthOfRow(this.camera, (i / W) | 0) > 2.5) this.embers.push({ x: i % W, y: (i / W) | 0, vx: (Math.random() - 0.5) * 6, vy: -(7 + Math.random() * 14), t: 0, life: 0.6 + Math.random() * 1.2 });
      }
    }
    if (!this.embers.length) return;
    const ctx = this.ctx;
    for (const q of this.embers) {
      q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx += Math.sin(q.t * 7 + q.y) * 10 * dt;
      const u = q.t / q.life;
      ctx.globalAlpha = Math.max(0, 1 - u * u);
      box(ctx, u < 0.3 ? '#fff0a0' : u < 0.65 ? '#ffa030' : '#c8401c', Math.round(q.x), Math.round(q.y), 1, 1);
    }
    ctx.globalAlpha = 1;
    this.embers = this.embers.filter(q => q.t < q.life);
  }

  /** Per-biome light and fog from the smoothed ambient weights (all ten, so three-way corners stay smooth). */
  private drawLight() {
    const ctx = this.ctx;
    let sum = 0, fa = 0;
    const t = [0, 0, 0], f = [0, 0, 0];
    this.amb.forEach((w, i) => {
      if (w <= 0) return;
      const L = lightOf(i);
      sum += w; fa += L.fogA * w;
      for (let k = 0; k < 3; k++) { t[k] += L.tint[k] * w; f[k] += L.fog[k] * w; }
    });
    if (sum <= 0) { sum = 1; t.fill(255); }
    const tr = tintMul(t.map(v => Math.round(v / sum)), this.skyTint), fr = tintMul(f.map(v => Math.round(v / sum)), this.skyTint);
    fa /= sum;
    ctx.globalCompositeOperation = 'multiply';
    // A fight draws its heroes after this pass: light the ground from where their lights were last frame.
    const lit = this.battle ? this.lastLit : litPoints, stand = this.battle && this.lastStage[0] ? this.lastStage : this.heroAt;
    if (this.partyLv > 0 && lit.length && stand[0]) {
      // [lights] After dark the party's lanterns and staffs light the ground round them (and ahead).
      this.lightMap ??= Object.assign(document.createElement('canvas'), { width: W, height: H });
      // From the airship the light falls on the ground below, where the shadows run out from, not on the deck's spot on screen.
      // (Zoomed in to stand on the deck, the lamps light the deck: its row and its size, whatever the altitude.)
      const cam = this.camera, deck = this.onDeck, crewY = stand.reduce((t, h) => t + (h?.y ?? 0), 0) / stand.filter(Boolean).length;
      const land = this.flight ? rowAt(cam, cam.dp, this.under - this.h0) : crewY, feetY = land + (crewY - land) * deck, px = pxAt(cam, cam.dp);
      drawLightMap(this.lightMap.getContext('2d')!, W, H, tr, this.partyLv, lit, feetY, px + (DECK_LAMP_PX - px) * deck, this.staffBeam(cam, lit));
      ctx.drawImage(this.lightMap, 0, 0, W, H);
    } else {
      ctx.fillStyle = `rgb(${tr.join(',')})`;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.globalCompositeOperation = 'source-over';
    // A light veil of the region's fog low on the screen (the distance haze is in the ground itself).
    const g = ctx.createLinearGradient(0, H - 70, 0, H);
    g.addColorStop(0, `rgba(${fr.join(',')},0)`);
    g.addColorStop(1, `rgba(${fr.join(',')},${(fa * 0.6).toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, H - 70, W, 70);
  }

  /** [lights] The ground a staff's light shoots across ahead of the party (screen points, a fan), or null. */
  private staffBeam(cam: Cam, lit: typeof litPoints) {
    // Up on the airship: no beam along the ground. In a fight: the stage is not this camera's ground, and the beam lay across it as a stray bright triangle (Todd 2026-12-25).
    if (this.flight || this.battle || !lit.some(l => l.kind === 'staff')) return null;
    const b = this.bodyRel;
    if (Math.cos(b) < 0.2) return null;   // walking toward the camera: the beam is behind the party
    const pts: { x: number; y: number }[] = [];
    for (let j = -2; j <= 2; j++) {
      const a = b + j * 0.14, r = 9;
      const d = cam.dp + r * Math.cos(a), lat = r * Math.sin(a);
      pts.push({ x: colAt(cam, d, lat), y: rowAt(cam, d, 0) });
    }
    return pts;
  }

  /** Region-tinted haze colour and strength from the ambient biome weights. */
  private hazeOf(skyHorizon: number[]) {
    let sum = 0, fa = 0;
    const f = [0, 0, 0];
    this.amb.forEach((w, i) => {
      if (w <= 0) return;
      const L = lightOf(i);
      sum += w; fa += L.fogA * w;
      for (let k = 0; k < 3; k++) f[k] += L.fog[k] * w;
    });
    const fog = sum > 0 ? f.map(v => v / sum) : [200, 210, 230];
    fa = sum > 0 ? fa / sum : 0.2;
    return { rgb: mix(mix(skyHorizon, [196, 212, 236], 0.3), fog, 0.45), dist: 420 / (0.5 + fa * 3.2) };
  }

  /**
   * Adaptive quality (bigworld/quality.ts): main.ts reports each frame's main-thread work (update +
   * draw, ms) at wall time `now` (s). Only the overworld view tunes it (interiors cost differently).
   */
  tuneFrame(ms: number, now: number) { if (!this.inside) tuneQuality(this.perf, ms, now); }
  /** The quality level, columns per sample, draw distance and ground render time (the FPS readout). */
  get quality(): { readonly lvl: number; readonly step: number; readonly far: number; readonly ground: number } { return this.perf; }

  /**
   * Pinch / wheel zoom: f > 1 pulls in. The default view is the close chase camera (0); pulling in
   * past it drops to the low camera behind the party's backs (down to ZOOM_CHASE, 2026-12-11).
   */
  zoomBy(f: number, held = false) {
    if (this.flight && f > 0) {
      let delta = Math.log2(f);
      this.flight.viewReady = this.flight.zoomed = true;
      if (this.scout.goal > 0 || (delta < 0 && (this.flight.zoom ?? this.zoomGoal) >= 0.999)) {
        const scoutDelta = delta > 0 ? Math.min(delta, this.scout.goal) : delta;
        this.scout.nudge(-scoutDelta, held);
        delta -= scoutDelta;
      }
      if (delta) this.flight.zoom = clamp((this.flight.zoom ?? this.zoomGoal) - delta * 0.8, ZOOM_CHASE, 1);
      return;
    }
    // t419u: past the widest chase view a pull-out climbs into the scout camera, and back down first.
    if (!this.inside && f > 0 && ((f < 1 && this.zoomGoal >= 0.999) || (f > 1 && this.scout.goal > 0))) {
      this.scout.nudge(-Math.log2(f), held);
      return;
    }
    this.setZoom(this.zoomGoal - Math.log2(f) * ZOOM_OCTAVE);
  }
  /** Double tap: close <-> wide (from the low chase camera, back to close). */
  toggleZoom() {
    if (this.flight) {   // low over the land <-> cruising
      this.flight.viewReady = true;
      if (this.scout.goal > 0) this.scout.set('walk');
      else { this.flight.zoom = 0; this.scout.nudge(this.airView, false); }
      return;
    }
    if (this.scout.up) { this.scout.set('walk'); return; }
    const from = this.zoomGoal;
    const to = from > 0.5 || from < -0.05 ? 0 : 1;
    this.zoomBy(Math.pow(2, (from - to) / 0.8));
  }
  /** Where the camera is heading on the zoom slider's scale (zoomscale.ts). */
  get zoomPlace() { return zoomPlace(this.flight?.zoom ?? this.zoomGoal, this.scout.goal); }
  /** The zoom slider: straight to `place`, never on to the map. `held`: under the thumb, else it stays there. */
  zoomTo(place: number, held = false) {
    if (this.inside) return;
    const { zoom, level } = zoomFrom(place);
    if (this.flight) { this.flight.viewReady = this.flight.zoomed = true; this.flight.zoom = zoom; } else this.setZoom(zoom);
    this.scout.nudge(level - this.scout.goal, held);   // even by 0: it is the player's choice now, not to be undone when a fight ends
  }
  private setZoom(zoom: number) {
    this.zoomGoal = clamp(zoom, ZOOM_CHASE, 1);
    try { localStorage.setItem(ZOOM_KEY, String(Math.round(this.zoomGoal * 100) / 100)); } catch { /* private mode */ }
  }
  /** Two-finger drag (logical px, up negative) climbs or descends the scout camera (t419u). */
  scoutDrag(dy: number) {
    if (this.inside) return;
    if (this.flight) this.flight.viewReady = this.flight.zoomed = true;
    this.scout.nudge(-dy / 110);
  }
  /** Fingers lifted after a pinch or drag: the scout camera settles on a stop. */
  scoutRelease() { this.scout.release(); }
  /** Back from the map zoomed all the way in: the world seen from bird's-eye (t419u). */
  scoutFromMap(instant = false) { if (!this.inside) this.scout.fromMap(instant); }
  /** The World Map opened: the world behind it goes back to the walking camera (no overlays on return). */
  scoutLeaveMap() { this.scout.leaveMap(); }
  /** The camera's forward heading (the map aligns its "up" with it on the handoff). */
  get viewUp(): V3 { return this.lookFrom(this.camUp ?? this.heading); }
  get zoomLevel() { return this.zoomGoal; }

  /** The camera this frame (the battle ease-in is applied by the caller). */
  get camera(): Cam { return lookCam(this.levelCamera, this.look.pitch); }

  /** The camera before the look-around tilts it (raised, where it swung round into a hill). */
  private get levelCamera(): Cam { return raised(this.roomCamera, this.look.lift); }
  /** ...and before it is raised: drawn back as it goes round a fight, until the whole of it fits from the side. */
  private get roomCamera(): Cam {
    const c = this.chaseCamera, ring = this.fightRing;
    return ring && this.look.yaw ? backed(c, ring.c * c.dp, ring.r * c.dp, smooth(0, 1.2, Math.abs(wrapRad(this.look.yaw))) * this.stageK) : c;
  }
  private get chaseCamera(): Cam {
    if (this.peacefulView) return deckCamera(this.peacefulCam(this.zoom, this.inside ? 0 : ease01(this.fightT)), this.onDeck);
    const walk = camAt(this.zoom, (1 + (STAGE_CLOSER - 1) * this.stageK) * (this.inside ? 1 : 1 + (CAMP_CLOSER - 1) * this.campScene.k) * (this.arrival && !this.inside ? this.arrival.zoom : 1) * (this.chat && !this.inside ? this.chat.zoom : 1));
    if (this.inside) return walk;
    const cam = deckCamera(this.scout.camera(walk), this.onDeck), shot = this.arrival?.shot;
    return shot ? mixCam(cam, shot.cam, this.arrival!.pose.w) : cam;
  }

  /** Peaceful View's camera; `w`: how far it has risen for a fight (the low camera sees too little ground for two rows of foes). */
  private peacefulCam(zoom: number, w: number): Cam {
    const c = camAt(zoom);
    return this.scout.camera(w > 0 ? mixCam(c, fightCam(c), w) : c);
  }

  /**
   * Stand the foes of a fight on the map on real ground (fight-ground.ts): laid out once, for the camera the
   * fight settles into, then projected afresh every frame, so they keep their feet on the land as the view moves.
   */
  private groundFight(dt: number, pc: { x: number; y: number } | null, h0: number) {
    const b = this.battle, chart = this.chart, g3 = this.g3;
    if (!b || this.inside || !pc) { this.fightSpots = null; this.fightTurn = 0; return; }
    const pos = this.pos, up = this.camUp ?? this.heading, alt0 = g3.altAt(chart, pc.x, pc.y);
    const axes = (u: V3) => ({ f: chart.dir(u), r: chart.dir(norm(cross(u, pos))) });
    // The camera at the end of the ease in.
    const cam = this.peacefulView ? this.peacefulCam(this.zoomGoal, 1) : this.scout.camera(camAt(Math.max(0, this.zoomGoal), STAGE_CLOSER));
    const mini = this.peacefulView ? { k: cam.heroScale / HERO_SCALE, y: rowAt(cam, cam.dp, 0) } : null;
    const scale = (mini?.k ?? 1) / pxAt(cam, cam.dp);
    let fs = this.fightSpots;
    if (!fs || fs.of !== b || fs.peaceful !== this.peacefulView || Math.abs(Math.log(scale / fs.scale)) > 0.2) {
      const old = fs?.of === b ? fs : null;
      const slots = old?.slots ?? b.foes.map(m => ({ ...stageFeet(m.side, m.fwd), size: m.look.size, bulk: bulkOf(m.look), fly: monsterRig(m.look, 0).body === 'winged' }));
      const ship = this.game.world!.airship?.p, sc = ship ? chart.toChart(ship) : null, sea = this.boat;
      const probeAt = (yaw: number): Probe => {
        const { f, r } = axes(turn(pos, tangent(pos, up), yaw));
        return (lat, fwd, fly) => {
          const x = pc.x + f.x * fwd + r.x * lat, y = pc.y + f.y * fwd + r.y * lat;
          if (x < 1 || y < 1 || x >= WIN - 1 || y >= WIN - 1) return { rel: 0, bad: true };
          const v = chart.fromChart(x, y), wet = chart.water(v);
          const bad = (wet ? !sea && !fly : (sea && !fly) || chart.partyBlocked(v))
            || (!!sc && Math.hypot(sc.x - x, sc.y - y) < 2.6)
            || chart.pois.some(q => Math.hypot(q.cx - x, q.cy - y) < 1.2);
          return { rel: g3.altAt(chart, x, y) - alt0, bad };
        };
      };
      const yaw = old ? 0 : bestYaw(cam, mini, slots, probeAt), { f, r } = axes(turn(pos, tangent(pos, up), yaw));
      this.fightTurn = old ? this.fightTurn : yaw;
      const foes: { at: V3; goal: V3; k: number; rel?: number }[] = placeFoes(cam, mini, slots, probeAt(yaw)).map((q, j) => {
        const goal = chart.fromChart(pc.x + f.x * q.fwd + r.x * q.lat, pc.y + f.y * q.fwd + r.y * q.lat);
        return { at: old?.foes[j]?.at ?? goal, goal, k: q.k };
      });
      fs = this.fightSpots = { of: b, peaceful: this.peacefulView, scale, slots, foes };
    }
    // This frame's view, without the look-around's turn and tilt.
    const now = this.chaseCamera, m1 = this.mini && { k: now.heroScale / HERO_SCALE, y: rowAt(now, now.dp, 0) }, { f, r } = axes(up), det = f.x * r.y - f.y * r.x;
    b.foes.forEach((m, j) => {
      const s = fs!.foes[j];
      if (!s) return;
      if (s.at !== s.goal) {
        const e = Math.min(1, dt * 5), d = angle(s.at, s.goal) * RADIUS;
        s.at = d < 0.02 ? s.goal : norm([0, 1, 2].map(i => s.at[i] + (s.goal[i] - s.at[i]) * e) as unknown as V3);
      }
      const c = chart.toChart(s.at);
      if (!c) return;
      const dx = c.x - pc.x, dy = c.y - pc.y;
      s.rel = g3.altAt(chart, c.x, c.y) - h0;
      const q = onStage(now, m1, (f.x * dy - f.y * dx) / det, (dx * r.y - dy * r.x) / det, s.rel);
      Object.assign(m, groundAt(q.x, q.y));
    });
  }

  /** How far the land under hero i's battle spot lifts it off the stage's flat line (`rise`: stage px, up negative), easing out on its run to a foe. */
  private heroLift(i: number, b: Battle) {
    const pc = this.fightSpots ? this.chart.toChart(this.pos) : null;
    if (!pc) return { rise: 0, rel: 0 };
    const cam = this.chaseCamera, mk = this.mini?.k ?? 1, home = partyHome(i), h = stageFeet(home.side, home.fwd), up = this.camUp ?? this.heading;
    const d = depthOfRow(cam, PARTY_Y + (h.y - PARTY_Y) * mk), lat = (h.x - CX) * mk * d / cam.f, fwd = d - cam.dp;
    const f = this.chart.dir(up), r = this.chart.dir(norm(cross(up, this.pos)));
    const rel = this.g3.altAt(this.chart, pc.x + f.x * fwd + r.x * lat, pc.y + f.y * fwd + r.y * lat) - this.h0;
    const run = clamp((partyFwd(i, b) - home.fwd) / Math.max(0.5, b.foes[0].fwd - home.fwd), 0, 1);
    const px = cam.vz * pxAt(cam, d) / mk, rise = clamp(-rel * px, -14, 10);
    // `rel`: the ground it stands on, over the party's, on its way to the foe's.
    return { rise: rise * (1 - run), rel: -rise / px * (1 - run) + (this.fightSpots!.foes[0]?.rel ?? 0) * run };
  }

  /** Screen row of the party's feet: PARTY_Y in the chase view; up high or looking around, the ground at its depth. */
  private feetRow(cam = this.camera) { return this.scout.up || this.look.on ? rowAt(cam, cam.dp, 0) : PARTY_Y; }

  /** Looking around (main.ts): on, dragged by CSS px, done. */
  lookPress() { this.look.press(); }
  lookDrag(dx: number, dy: number) { this.look.drag(dx, dy); }
  lookRelease() { this.look.release(); }
  /**
   * A tap while looking around (Todd 2026-12-29: "if I see a landmark or something, I should be able to tap on it and
   * send my party there"): only on a thing in view (a place, a foe, a chest, a traveller), never the open ground, so
   * a short drag steers nobody. 'go': the party sets off, and the camera follows it from the way the view faced.
   */
  lookTap(x: number, y: number, cssPerUnit = 2): 'go' | 'chat' | null {
    if (!this.mayLook) return null;
    const said = this.talk;
    if (!this.tapView(x, y + Math.round(this.lift), cssPerUnit, true)) return null;
    if (this.talk && this.talk !== said) return 'chat';
    // The chase camera takes over the view as it is turned now, instead of swinging back to the old heading first.
    if (this.look.yaw) { this.camUp = tangent(this.pos, this.viewUp); this.look.faced(); looseReset(this.loose); this.turnUntil = this.clock + 2; }
    return 'go';
  }
  /** May the player look around? Not while a scene has the camera, nor on the way to the map. */
  get mayLook() {
    return !this.inside && !this.arrival && !this.chat && !this.opening
      && !this.defeat && !this.campScene.on && !this.campScene.shown && !this.lookout && !this.vscene && this.scout.level <= LEVEL.high + 0.05;
  }
  /** Up vector `u` turned with the look-around. */
  private lookFrom(u: V3): V3 { return this.look.yaw ? turn(this.pos, tangent(this.pos, u), this.look.yaw) : u; }
  /** The ground renderer's camera axes (chart tiles) without the look-around's turn: what the party stands and steps by. */
  private get camAxes(): { fx: number; fy: number; rx: number; ry: number } {
    const g3 = this.g3, a = this.look.yaw;
    if (!a) return g3;
    const c = Math.cos(a), s = Math.sin(a);
    return { fx: g3.fx * c - g3.rx * s, fy: g3.fy * c - g3.ry * s, rx: g3.rx * c + g3.fx * s, ry: g3.ry * c + g3.fy * s };
  }
  /** One frame of looking around; the ship or airship is seen from its new side at once (deckScene only eases its own turns). */
  private stepLook(dt: number) {
    const look = this.look, was = look.yaw;
    const quiet = !!this.battle && this.peacefulView;
    // Round a fight the view stays on the fight: level at most, never up into the sky.
    look.step(dt, this.mayLook, this.battle && !quiet ? 0 : undefined);
    if (!look.on) this.inPlace = quiet ? 1 : 0;
    else if (quiet) this.inPlace = Math.min(1, this.inPlace + dt / 0.8);
    else if (!this.peacefulView) this.inPlace = Math.max(0, this.inPlace - dt / 0.8);
    const d = wrapRad(look.yaw - was);
    this.lookTurn = Math.abs(d) > 1e-4;
    if (d && this.deck) this.deck.yaw = wrapRad(this.deck.yaw - d);
  }
  /** Tiles ahead of the party the look-around turns about. */
  private get lookPivot() {
    const ref = this.chaseCamera;
    return (this.fightRing ? this.fightRing.c * ref.dp * this.stageK : 0) - ref.dp * ease01(this.inPlace) * (1 - this.stageK);
  }
  /** The ground point the turned view is centred on. */
  private lookSpot(c: number, up: V3): { p: V3; up: V3 } {
    if (!c) return { p: this.pos, up };
    const mid = walk(this.pos, tangent(this.pos, this.camUp ?? this.heading), c).p, p = walk(mid, tangent(mid, up), -c).p;
    return { p, up: tangent(p, up) };
  }
  /** Canvas spot of the party's feet (null: out of view). */
  private partyAt(): { x: number; y: number } | null {
    const v = this.look.on && !this.inside ? this.lookPlace(this.lookPivot) : null;
    if (!v) return { x: VIEW_X, y: this.feetRow() };
    const d = v.cam.dp + v.c * (1 - Math.cos(v.yaw));
    return d < 1.6 ? null : { x: colAt(v.cam, d, v.c * Math.sin(v.yaw)), y: rowAt(v.cam, d, 0) };
  }
  private lookPlace(c: number): FightView {
    const ref = this.chaseCamera;
    return { ref, cam: this.camera, yaw: this.look.yaw, c, mini: this.mini };
  }
  /** Swung round, the lens may be in a hillside: raise it until it sees the party over the ground between. */
  private liftLook(dt: number, p: V3, up: V3) {
    const look = this.look;
    if (!look.yaw && look.lift === 1) return;
    const cam = this.roomCamera;
    look.raise(this.h0 < 0 || this.inPlace > 0.5 ? 1 : clearance(cam, look.yaw, d => {
      const c = this.chart.toChart(walk(p, up, d - cam.dp).p);
      return c ? this.g3.altAt(this.chart, c.x, c.y) - this.h0 : 0;
    }), dt);
  }

  /**
   * The chase camera (design §3.3): the ground ray-marched from behind and above the party, then
   * every standing thing (props, places, foes, chests, the party, far landmarks) as a billboard,
   * far to near, each clipped by nearer terrain.
   */
  private drawWorld() {
    const g = this.game, ctx = this.ctx, chart = this.chart, g3 = this.g3;
    const dt = clamp(this.clock - this.drawClock, 0, 0.1);
    this.drawClock = this.clock;
    this.stepLook(dt);
    // The view is centred on the party, except while an arrival's camera looks round a landmark: `p` and `up`
    // are the view's, this.pos and `pc` the party's.
    let p = this.pos, up = this.cameraUp();
    const shot = this.inside || this.peacefulView ? null : this.arrival?.shot ?? null, pose = shot ? this.arrival!.pose : null, sw = pose?.w ?? 0;
    if (pose) ({ p, up } = this.arrivalView(pose, up));
    // The low chase camera (zoom < 0) is for walking: fights, short arrivals and interiors ease back to the close view
    // (an arrival's shot brings its own camera and eases back to the player's).
    const zoomTo = this.flight?.zoom ?? (!this.peacefulView && (this.battle || (this.arrival && !shot) || this.inside) ? Math.max(0, this.zoomGoal) : this.zoomGoal);
    this.zoom += (zoomTo - this.zoom) * Math.min(1, dt * 6);
    // A fight on the map (design §3.3): no cut; the camera eases in while the party and foes take
    // their battle spots, then eases back out as the party walks on.
    const staged = !!this.battle && !this.inside && !this.peacefulView;
    this.stageT = clamp(this.stageT + (staged ? dt / STAGE_IN : -dt / STAGE_OUT), 0, 1);
    this.stageK = this.stageT * this.stageT * (3 - 2 * this.stageT);
    this.fightT = clamp(this.fightT + (this.battle && !this.inside && this.peacefulView ? dt / STAGE_IN : -dt / STAGE_OUT), 0, 1);
    // GB-137: the campfire rest clears its ground like a fight does (props round it fade, ones in front thin out)
    const camped = !this.peacefulView && !staged && !this.inside && this.campScene.on;
    // Props clear the fight in Peaceful View too, where it plays as a miniature on the map (Todd 2026-12-24:
    // "These cacti make it hard to see the battle"); this.mini takes them to the stage's own pixels.
    const fought = !!this.battle && !this.inside;
    this.laneT = laneStep(this.laneT, dt, fought || camped);
    if (camped) this.lane = laneBox(campTents().map(t => campPx(t.x, t.y)), SEATS.map(t => campPx(t.x, t.y)), false);
    else if (fought) {
      const b = this.battle!;
      const seen = (side: number, fwd: number) => { const q = stageFeet(side, fwd); return stageTo(this.fightView, q.x, q.y); };   // (last frame's view)
      const foes = b.foes.map(m => seen(m.side, m.fwd)), heroes = [0, 1, 2, 3].map(i => seen(partySide(i), partyFwd(i, b))), all = [...foes, ...heroes];
      // (from another side either of them may be the nearer; those behind the camera don't count)
      const shown = all.filter(q => Math.abs(q.x) < 1000);
      this.lane = laneBox(this.fightView ? shown : foes, this.fightView ? shown : heroes,
        !!b.foe.boss || b.foes.some(m => m.look.size === 3 || bulkOf(m.look) > 1));
    } else if (this.laneT === 0) this.lane = null;   // keep the last lane while props fade back in
    this.arenaT = arenaStep(this.arenaT, dt, fought || camped, this.moving);
    if (camped) this.arena = arenaMask(SEATS.map(t => campGround(t.x, t.y)), campTents().map(t => campGround(t.x, t.y)));
    else if (fought) {
      const b = this.battle!;
      this.arena = arenaMask([0, 1, 2, 3].map(i => ({ side: partySide(i), fwd: partyFwd(i, b) })), b.foes.map(m => ({ side: m.side, fwd: m.fwd })));
    } else if (this.arenaT === 0) this.arena = null;   // keep the last arena while props regrow
    this.victoryT = Math.max(0, this.victoryT - dt);
    setVictory(this.victoryT > 0);
    // Looking around turns the view about the fight, or where the camera stands (fight-view.ts).
    if (staged) {
      const c = fightCircle(this.chaseCamera, [...this.battle!.foes.map((m, j) => ({ ...stageFeet(m.side, m.fwd), rel: this.fightSpots?.foes[j]?.rel })), ...[0, 1, 2, 3].map(i => { const q = partyHome(i); return stageFeet(q.side, q.fwd); })]);
      const ring = this.fightRing ??= c, e = Math.min(1, dt * 4);
      ring.c += (c.c - ring.c) * e; ring.r += (c.r - ring.r) * e;
    } else if (this.stageT === 0) this.fightRing = null;
    const pivot = this.look.on && !pose ? this.lookPivot : 0;
    if (pivot) ({ p, up } = this.lookSpot(pivot, up));
    this.viewP = p;
    const right = norm(cross(up, p));
    this.liftLook(dt, p, up);
    const cam = this.camera, mc = this.battle ? this.chaseCamera : cam;   // the stage is laid out for the fight's own view
    this.mini = this.peacefulView ? { k: mc.heroScale / HERO_SCALE, y: rowAt(mc, mc.dp, 0) } : null;
    this.fightView = this.look.on && !this.inside && (this.battle || this.stageT > 0) ? this.lookPlace(pivot) : null;
    const pc = chart.toChart(this.pos), vpc = chart.toChart(p);
    this.groundFight(dt, chart.toChart(this.pos), this.h0 < 0 && pc ? g3.altAt(chart, pc.x, pc.y) : this.h0);
    // A fight in or beside a forest stands in a clearing ringed by trees (backdrop.ts, t415u): laid
    // out once per fight, faded in and out with the staging camera.
    if (staged && !this.ring && pc) this.ring = this.makeRing(pc);
    else if (!staged && this.stageT === 0) this.ring = null;
    let ht = pc ? g3.altAt(chart, pc.x, pc.y) : Math.max(0, this.h0);
    if (sw > 0) ht += (this.arrivalSite!.alt - ht) * sw;   // the shot stands on the landmark's own ground
    this.under = ht;
    if (this.flight && this.h0 >= 0) {
      // Aloft, the view and the ship keep their height over mountains and valleys, unless one takes up most of the drop.
      const room = this.airRoom(cam), h = this.h0 + clamp(ht - this.h0, -AIR_DRIFT * dt, AIR_DRIFT * dt);
      ht = clamp(h, ht - room, ht + room);
    }
    this.h0 = this.h0 < 0 ? ht : this.h0 + (ht - this.h0) * Math.min(1, dt * 5);
    const h0 = this.h0;
    const amb = this.ambient, ba = BIOMES[amb.a], bb = BIOMES[amb.b];
    const skyRgb = (i: number) => mix(hexRgb(ba.sky[i]), hexRgb(bb.sky[i]), amb.k);
    this.updateSky(dt, h0);
    let sky = skyGradient([skyRgb(0), skyRgb(1), skyRgb(2)], this.light, this.weather.cloud);
    const haze = this.hazeOf(sky[2]);
    haze.rgb = mix(haze.rgb, sky[2], Math.max(this.light.night * 0.75, this.light.warm * 0.4));   // dusk and night hazes
    ({ sky, haze: haze.rgb } = moonlight(sky, haze.rgb, this.light, this.highUp));
    // Nearly at the map: its terrain covers the whole view, so the world under it needn't be drawn.
    this.labelMarks = [];
    if (this.scout.fade >= 1 && !this.inside && groundDepth(cam, 0) > 0 && this.drawMapGround(cam, up, h0)) { this.scoutCands = []; return; }
    const sl = this.scout.level, reach = scoutReach(sl, this.perf.far, haze.dist);
    // Far cells computed per frame (~10-20 us each on a phone): a 2000-tile view fills in about half a
    // second after a turn or a jump, nearer cells first (ground3d.ts FAR_RESERVE_D), each fading in.
    // Only the slowest phones (the last quality rung) compute half as many per frame: a short budget
    // leaves far forest filling in at the horizon as the party walks.
    this.hf.budget = (sl > 0.05 ? 160 : 96) >> (this.perf.lvl >= 3 ? 1 : 0);
    reach.far = Math.min(reach.far, 2600);   // the scout camera's extra reach, within the heightfield cache
    this.lively.sync(chart);   // [lively] farms clear their ground before the ground and the props are drawn
    const t0 = performance.now();
    const lit = clamp(townLightLevel(this.light), 0, 1) * 0.85;
    // Keep the field clear until the heroes have walked back from their battle spots.
    const hideStructures = staged || this.stageT > 0;
    // Town and castle walls between the camera and the party turn see-through over the heroes (as trees do).
    const hsG = Math.max(0.6, cam.heroScale);
    const us = this.partyAt();
    const ghost = hideStructures || this.scout.up || sw > 0.97 || !us ? null : { x: us.x, y: us.y - 14 * hsG, rx: 34 * hsG * (1 - sw), ry: 30 * hsG * (1 - sw), d: cam.dp + 0.6 };
    g3.render({ cam, chart, hf: this.hf, p, fwd: up, right, h0, sky, transparentSky: true, haze: haze.rgb, fog: reach.fog, clock: this.clock, snowing: this.weather.precip === 'snow' ? this.weather.wet : 0, step: this.perf.step, far: reach.far, farStep: reach.farStep, lit, hideStructures, farStructs: hideStructures ? undefined : this.farStructs(cam, p, up, right), propReach: this.propReach, ghost });
    this.perf.ground += (performance.now() - t0 - this.perf.ground) * 0.1;
    // The rainbow hangs opposite the sun in the world (rainbow.ts), so it is placed from the camera's
    // compass bearing: turn and it slides across and out of the view like the hills beneath it.
    const viewAz = compassBearing(p, up, this.planet.spawn);
    const bowA = this.weather.rainbow * bowSunFactor(this.sun.elev) * this.light.day * (1 - smooth(0.45, 0.8, this.weather.cloud));
    const bow = bowA > 0.01 ? bowView(this.sun, viewAz, cam.f, cam.hy, W, CX) : null;
    // Stars, sun and moon hang on the same world bearings through the same projection (celestial.ts).
    const skyView = { az: viewAz, f: cam.f, hy: cam.hy, cx: CX, tilt: lookSky(this.levelCamera, this.look.pitch) };
    const backdrop = ctx.createLinearGradient(0, 0, 0, Math.max(1, cam.hy + 40));
    sky.forEach((rgb, i) => backdrop.addColorStop([0, 0.6, 1][i], `rgb(${rgb.join(',')})`));
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, W, H);
    drawSun(ctx, W, H, this.light, this.weather.cloud, skyView, this.sun, this.sunDisc, this.round, this.clock);
    this.buffer.getContext('2d')!.putImageData(this.ground, 0, 0);
    ctx.drawImage(this.buffer, 0, 0);
    drawRainbow(ctx, W, bow, bowA, x => g3.skyTop(x));
    const axis = climateAxis(g.seed, this.planet.spawn), lat = dot(p, axis);
    this.nightSky.open(ctx, { light: this.light, cloud: this.weather.cloud, clock: this.clock, skyTop: x => g3.skyTop(x), view: skyView, sun: this.sun, moon: this.moon, round: this.round,
      globe: globeView(p, up, right, this.planet.spawn, this.light.hour),
      lat: Math.abs(lat), poleAz: compassBearing(p, tangent(p, scale(axis, lat < 0 ? -1 : 1)), this.planet.spawn) });
    // Near towns and castles: the hi-res layer over the ground (and over the sun and moon behind them).
    this.blitHi(0, g3.hiPx, g3.hiBox, 1);
    // How far the view has turned (radians, unwrapped, + = right), for the near-air particles.
    if (this.lastViewAz !== null) this.skyYaw += bearingStep(this.lastViewAz, viewAz) * Math.PI / 180;
    this.lastViewAz = viewAz;
    if (this.skyDebug) this.drawSkyDebug(viewAz, bowA, cam.f);
    this.lamps.length = 0;
    // [shadows] This frame's casting light: the sun by day, the party's lanterns and staffs after dark.
    this.casters.length = 0;
    this.partyLv = this.inside ? 0 : partyLightLevel(this.light.night, this.light.warm);
    this.shadowLight = debugLight() ?? castingLight(this.sun.elev, this.sun.az, viewAz, this.weather.cloud, this.partyLv, this.lampHeight(cam));
    setPartyLights(this.partyLv, true);

    const enhanced = lighting();
    const objs: { d: number; draw: () => void }[] = [];
    /** Screen spot of a chart point standing on the ground (`lift` tiles above it). */
    const proj = (cx: number, cy: number, lift = 0) => {
      const c = g3.toCam(cx, cy);
      if (c.d < 2) return null;
      const h = g3.altAt(chart, cx, cy);
      return { d: c.d, x: colAt(cam, c.d, c.lat), y: rowAt(cam, c.d, h - h0 + lift), k: pxAt(cam, c.d) / PX_REF };
    };
    const projQ = (q: V3) => { const c = chart.toChart(q); return c ? proj(c.x, c.y) : null; };
    /** Queue a billboard at a spot, scaled by `k`; clipped by nearer terrain unless `free`. */
    // [shadows] `cast` draws the sprite's silhouette (feet at the origin) for its shadow (bigworld/shadows.ts).
    const at = (s: { d: number; x: number; y: number } | null, k: number, render: () => void, bias = 0, free = false, cast?: (c: CanvasRenderingContext2D) => void, party = false, rig?: Rig, tall = 0) => {
      if (!s || s.x < -48 || s.x > W + 48 || s.y < -4 || s.y > H + 80 + tall * k) return;
      const occ = free ? H : g3.occAt(s.x, s.d - 0.6);
      if (occ < s.y - 90 * k) return;
      if (cast && this.shadowLight) this.casters.push({ x: s.x, y: s.y, d: s.d, k, rig, draw: cast, clip: !free || party, party, keep: party ? ghost : null });
      objs.push({ d: s.d - bias, draw: () => {
        ctx.save();
        // Clipped column by column by what stands in front (a house corner cuts it where it stands).
        if (!free) g3.clipOcc(ctx, s.x - 28 * k, s.x + 28 * k, s.d - 0.6);
        ctx.translate(Math.round(s.x), Math.round(s.y));
        if (k !== 1) ctx.scale(k, k);
        render();
        ctx.restore();
      } });
    };

    this.shotBox = [];
    if (shot && sw > 0) {
      // Trees and rocks between the camera and the landmark, or the heroes where they stood last frame (drawProps thins them out).
      const c = chart.toChart(this.arrivalSite!.p), m = c ? proj(c.x, c.y) : null;
      if (m) { const r = Math.max(shot.size.R, 5) * pxAt(cam, m.d); this.shotBox.push({ x0: m.x - r, x1: m.x + r, y0: m.y - shot.size.top * pxAt(cam, m.d), y1: PARTY_Y, d: m.d - shot.size.R, w: sw }); }
      for (const h of this.heroAt) if (h) this.shotBox.push({ x0: h.x - 9, x1: h.x + 9, y0: h.y - 30 * cam.heroScale, y1: h.y, d: h.d, w: sw });
    }
    this.drawProps(objs, cam, h0);
    // [lively] Wildflowers and tilled fields on the ground; crops, fences, barns into the sorted sprites.
    if (!this.scout.up) {
      const lv = this.livelyView ??= { ctx, g3, cam, chart, h0, W, H, pxRef: PX_REF, propK: PROP_K, clock: 0 };
      lv.cam = cam; lv.chart = chart; lv.h0 = h0; lv.clock = this.clock;
      this.lively.begin(lv); this.lively.drawGround(lv, vpc);
      if (!hideStructures) this.lively.queue(lv, objs, vpc);
    }
    if (this.ring?.trees.length && this.stageK > 0.01) this.drawRing(objs, cam, h0);
    if (hideStructures) this.marks = [];
    else this.queueLandmarks(objs, cam, p, up, h0, haze.rgb);

    const arr = this.arrival, labels: { name: string; x: number; y: number; a: number }[] = [];
    this.scoutCands = [];
    this.arrivalAt = null;
    if (!hideStructures) for (const poi of chart.pois) {
      if (this.shardTaken(poi)) continue;
      const s = proj(poi.cx, poi.cy);
      if (!s || s.d > cam.dp + 50) continue;
      const pal = this.planet.regions[poi.region]?.palette ?? this.palette;
      const spec = this.lmSpec(poi);
      const here = arr?.id === poi.id;
      // A 3D landmark (landmark3d.ts): labels go over its real top; it does not grow on arrival (only sprites did),
      // and the party gathers in front of it, not in its middle.
      const lm3 = this.sculpture(poi);
      const pk = s.k * (poi.kind === 'wonder' ? 2 : 1.24) * PROP_K * (poi.kind === 'castle' ? CASTLE_NEAR_K : 1) * (here && !lm3 ? arr!.scale : 1);
      const lmH = lm3 ? lm3.top / PLACE_PX : spec?.h ?? 32;
      if (here) {
        // The shot keeps the landmark clear of the card's own band under the HUD; the short stop has it over its top.
        this.arrivalAt = shot ? { x: CX, y: CARD_TOP } : { x: s.x, y: s.y - (lmH + 8) * pk - 4 };
      }
      // Up high (t419u): towns and landmarks get floating labels.
      if (this.scout.overlay > 0 && SCOUT_LABEL.has(poi.kind)) this.scoutCands.push({ text: shownName(this.game, poi), x: s.x, y: s.y - 30 * pk, d: s.d, prio: poi.kind === 'landmark' ? 1 : 2, lm: poi });
      // Landmarks already visited wear a small name label when near (t400u).
      if (!here && spec && s.d < 26 && this.explorer.known(poi.id) && !this.scout.up) labels.push({ name: poi.name, x: s.x, y: s.y - lmH * pk - 3, a: clamp((26 - s.d) / 6, 0, 1) });
      const ar = !here && this.arena && this.arenaT > 0 && this.clears(s.x, s.y) ? arenaLook(this.arenaT) : null;   // t401u
      const la = here ? 1 : this.laneFade(s.x - 14 * pk, s.y - 40 * pk, s.x + 14 * pk, s.y) * (ar ? ar.alpha : 1);
      if (la <= 0.01) continue;
      // Towns and castles stand as real walls, towers and houses (structures.ts): no sprite.
      if (lm3 || (hasStructure(poi) && peekStructure(g.seed, poi.id))) continue;
      at(s, pk * (ar ? ar.scale : 1), () => {
        ctx.globalAlpha *= la; poiSprite(ctx, poi.kind as PoiKind, pal, this.clock, this.explorer.known(poi.id), spec);
        if ((poi.kind === 'town' || poi.kind === 'port') && this.light.night + this.light.warm > 0.05) {
          const m = ctx.getTransform();   // lit windows after the night tint (t389u)
          for (const [wx, wy] of TOWN_WINDOWS) this.lamps.push({ x: (m.e + m.a * wx) / BASE, y: (m.f + m.d * wy) / BASE, k: m.a / BASE });
        }
      }, 0, false, c => { c.globalAlpha *= la; poiSprite(c, poi.kind as PoiKind, pal, this.clock, this.explorer.known(poi.id), spec); });
    }
    if (!hideStructures) this.markNear(cam, proj);
    const sf = this.peacefulView ? 0 : this.stageK;
    // [fieldtap] What can be tapped this frame: rings at the feet, small tags, a hop when tapped.
    this.tapBoxes = [];
    const tags: { text: string; x: number; y: number; color: string; a: number }[] = [];
    const live = !this.battle && sf < 0.5 && !this.scout.up && !this.travel;
    // Monsters stay tappable up high too (hilltop / bird's-eye): small there, but still a fight on a tap.
    const liveFoe = !this.battle && sf < 0.5 && !this.travel && this.scout.fade < 0.5;
    const hopK = (id: string) => bounce(this.clock - (this.hops[id] ?? -9));
    if (this.enemy && sf < 0.999) {
      const e = this.enemy, s = projQ(e.p);
      // A group the party has walked past stays tappable while it is still in view (tap: turn back and fight).
      if (s && liveFoe) {
        const kind = e.rare ? 'rare' : 'foe', id = kind;
        const sk = (z: number) => z === 3 ? 2 : z === 2 ? 1.4 : 1;
        const xs = e.group ? e.group.map((m, j) => ({ x: s.x + m.side * 16 * s.k, k: s.k * (m.look.size === 1 ? 0.8 : 0.95) * sk(m.look.size) * bulkOf(m.look) })) : [{ x: s.x, k: s.k * (e.look.size === 1 ? 0.85 : 1) * sk(e.look.size) * bulkOf(e.look) }];
        const x0 = Math.min(...xs.map(q => q.x - 12 * q.k)), x1 = Math.max(...xs.map(q => q.x + 12 * q.k)), h = Math.max(...xs.map(q => 26 * q.k));
        // The box reaches up over the name tag (a tag over the trees is often all that shows of it).
        this.tapBoxes.push({ kind, id, x: (x0 + x1) / 2, y: s.y, w: x1 - x0, h: h + 10, d: s.d });
        const fade = live && !e.left ? clamp((24 - s.d) / 6, 0, 1) : 0;
        if (fade > 0) {
          const label = e.rare ? `\u2605 ${e.name}` : e.tapped ? `\u00bb ${e.name}` : e.name;
          tags.push({ text: label, x: (x0 + x1) / 2, y: s.y - h - 2, color: e.rare ? '#ffe066' : e.pick?.choice === 'fight' || e.tapped ? '#ffb39a' : '#e8dcd0', a: fade });
          at({ d: s.d + 0.4, x: (x0 + x1) / 2, y: s.y }, 1, () => drawRing(ctx, kind, Math.max(7, (x1 - x0) / 2), this.clock), 0);
        }
      }
      if (s) {
        ctx.globalAlpha = 1;
        const fade = (render: () => void) => () => { ctx.globalAlpha = 1 - sf; render(); ctx.globalAlpha = 1; };
        this.foeMap = [];
        // [variety] On the move (giving chase) it walks; otherwise it idles where it stands.
        const moving = e.chase && !e.left ? ACT.Walk : ACT.Idle;
        if (e.group) {
          // [groups] the whole group on the map in its stage formation, shrunk to a cluster (back row behind).
          const g0 = e.group;
          for (let j = 0; j < g0.length; j++) {
            const m = g0[j];
            const k = s.k * (m.look.size === 1 ? 0.8 : 0.95);
            this.foeMap[j] = { x: s.x + m.side * 16 * s.k, y: s.y - (m.fwd - g0[0].fwd) * 10 * s.k, k };
          }
          for (let j = g0.length - 1; j >= 0; j--) {
            const m = g0[j], fm = this.foeMap[j];
            at({ d: s.d + (m.fwd - g0[0].fwd) * 0.8, x: fm.x, y: fm.y }, fm.k * hopK(e.rare ? 'rare' : 'foe'), fade(() => foe(ctx, m.look, this.clock + j * 0.37, false, moving)), 0, false, c => { c.globalAlpha *= 1 - sf; foe(c, m.look, this.clock + j * 0.37, false, moving); }, false, monsterRig(m.look,this.clock));
          }
        } else {
          const k = s.k * (e.look.size === 1 ? 0.85 : 1);
          this.foeMap = [{ x: s.x, y: s.y, k }];
          at(s, k * hopK(e.rare ? 'rare' : 'foe'), fade(() => foe(ctx, e.look, this.clock, false, moving)), 0, false, c => { c.globalAlpha *= 1 - sf; foe(c, e.look, this.clock, false, moving); }, false, monsterRig(e.look,this.clock));
        }
      }
    }
    // Stash props (chestSites.ts): the cart, campfire, grave or fallen adventurer a wild chest stands beside.
    for (const st of this.stashes) {
      if (st.kind !== 'stash') continue;
      const s = projQ(st.propP);
      if (s && s.x > -32 && s.x < W + 32) at(s, s.k * 1.1, () => stashProp(ctx, st.prop, this.clock), 0, false, x => stashProp(x, st.prop, this.clock));
    }
    // Opened chests stay where they were, open and empty: scenery (no glint, marker, ring or tap).
    for (const c of openChestsShown(g, this.opening?.p)) {   // the reveal draws the one opening now
      const s = projQ(c.p);
      if (s && s.x > -24 && s.x < W + 24) at(s, s.k * 0.9, () => { ctx.save(); ctx.globalAlpha *= openChestAlpha(c); chest(ctx, true, c.tier, true); ctx.restore(); }, 0, false, x => { x.globalAlpha *= openChestAlpha(c); chest(x, true, c.tier, true); });
    }
    if (this.opening?.p) { const o = this.opening; at(projQ(o.p!), cam.heroScale * 0.9, () => this.treasureReveal.drawChest(ctx, o.tier)); }
    if (this.treasure) {
      const t = this.treasure, s = projQ(t.p);
      if (s && live) {
        this.tapBoxes.push({ kind: 'chest', id: 'chest', x: s.x, y: s.y, w: 16 * s.k, h: 22 * s.k, d: s.d });
        at({ d: s.d + 0.4, x: s.x, y: s.y }, 1, () => drawRing(ctx, 'chest', Math.max(6, 9 * s.k), this.clock, 1.7));
      }
      if (s) at(s, s.k * 0.9 * hopK('chest'), () => {
        chest(ctx, false, t.tier);
        // Glints: small four-point twinkles that pop on and off at a few spots on the lid.
        const GLINTS = [[-8, -15], [7, -19], [10, -9], [-3, -21]] as const;
        for (let i = 0; i < GLINTS.length; i++) {
          const ph = (this.clock * 1.3 + i * 0.37) % 1;
          if (ph > 0.3) continue;
          const r = ph < 0.1 || ph > 0.2 ? 1 : 2, [gx, gy] = GLINTS[i];
          box(ctx, '#fffbe0', gx, gy - r, 1, 2 * r + 1);
          box(ctx, '#fffbe0', gx - r, gy, 2 * r + 1, 1);
          box(ctx, '#ffffff', gx, gy, 1, 1);
        }
        // A gently bobbing marker over the chest: a small gold arrow pointing down at it.
        const y = -34 + Math.round(Math.sin(this.clock * 3) * 2);
        box(ctx, '#5a3a10', -4, y - 1, 9, 2);
        box(ctx, '#ffd75a', -3, y, 7, 1);
        box(ctx, '#ffd75a', -2, y + 1, 5, 1);
        box(ctx, '#fff1a8', -1, y + 2, 3, 1);
        box(ctx, '#fff6c2', 0, y + 3, 1, 1);
      }, 0, false, x => chest(x, false, t.tier));
    }

    // [fieldtap] Wayside folk: ambling about their homes, turning, an emote now and then; a ring and a tag when near.
    this.npcAt = null;
    if (!this.battle) for (const n of this.folk.folk.values()) {
      const s = projQ(n.p);
      if (!s || s.x < -24 || s.x > W + 24) continue;   // off to the side or behind: drawn when back in view
      if (n.to) { const t = projQ(n.to); if (t && Math.abs(t.x - s.x) > 0.2) n.face = t.x > s.x ? 1 : -1; }
      const k = s.k * 0.85;
      if (this.talker === n.id) this.npcAt = { x: s.x, y: s.y - 30 * k };
      if (live) {
        this.tapBoxes.push({ kind: 'npc', id: n.id, x: s.x, y: s.y, w: 16 * k, h: 28 * k, d: s.d });
        at({ d: s.d + 0.4, x: s.x, y: s.y }, 1, () => drawRing(ctx, 'npc', Math.max(6, 8 * k), this.clock, 3.1 + (n.n & 7)));
        const fade = clamp((22 - s.d) / 6, 0, 1);
        if (fade > 0) tags.push({ text: n.talked ? n.name : `\u2026 ${n.name}`, x: s.x, y: s.y - 30 * k - 2, color: '#bfe6ff', a: fade });
      }
      const walking = !!n.to, em = n.emote;
      // GB-135: four-way facing on screen: down the screen shows the face, up the screen the back.
      const ff = this.folkFace.get(n.id) ?? { f: 'down' as Facing, look: n.face };
      // (townsfolk keep the four cardinal views; the heroes walk eight ways)
      if (walking) { const t = projQ(n.to!); if (t) ff.f = cardinalFrom(t.x - s.x, t.y - s.y, ff.f, 0.2); }
      else if (this.talker === n.id && this.heroAt[0]) ff.f = cardinalToward(s.x, s.y, this.heroAt[0].x, this.heroAt[0].y, ff.f);
      else if (n.look && n.look === this.pos && this.heroAt[0]) ff.f = cardinalToward(s.x, s.y, this.heroAt[0].x, this.heroAt[0].y, ff.f);   // [lively] turns to the party
      else if (n.look) { const t = projQ(n.look); if (t) ff.f = cardinalToward(s.x, s.y, t.x, t.y, ff.f); }   // [lively] faces a chat partner
      else if (n.face !== ff.look) ff.f = n.face < 0 ? 'left' : 'right';   // looking about while standing
      ff.look = n.face;
      this.folkFace.set(n.id, ff);
      at(s, k * hopK(n.id), () => {
        // [lively] work and chat: a bob or a squash, and the hoe, broom or load in hand.
        const pose = actPose(n.act, this.clock, n.n & 7), dy = pose.dy, sy = pose.sy;
        if (dy || sy !== 1) { ctx.save(); ctx.translate(0, -Math.round(dy)); ctx.scale(1, sy); }
        drawTownsperson(ctx, FOLK_LOOK[n.spec.kind] ?? { job: n.spec.job, hat: n.spec.hat }, ff.f, walking ? this.clock * 1.6 + (n.n & 3) * 0.25 : null, this.clock, n.n);
        if (n.act || n.carry) drawHeld(ctx, n.act, n.carry, ff.f === 'right' ? 1 : ff.f === 'left' ? -1 : 0, this.clock + (n.n & 7) * 0.13);
        if (dy || sy !== 1) ctx.restore();
        if (em) {
          // A little emote bubble over the head.
          const y = -40 - Math.round(Math.min(1, (1.6 - em.t) * 6) * 2);
          box(ctx, ink, -6, y - 1, 13, 11); box(ctx, '#fbf8ef', -5, y, 11, 9); box(ctx, '#fbf8ef', -1, y + 9, 3, 2);
          ctx.font = `bold 8px ${PIXEL_FONT}`; ctx.textAlign = 'center'; ctx.fillStyle = em.e === '\u2665' ? '#d04060' : '#2a2438';
          ctx.fillText(em.e, 0.5, y + 8);
        }
      }, 0, false, c => {
        const pose = actPose(n.act, this.clock, n.n & 7);
        c.translate(0, -Math.round(pose.dy)); c.scale(1, pose.sy);
        drawTownsperson(c, FOLK_LOOK[n.spec.kind] ?? { job: n.spec.job, hat: n.spec.hat }, ff.f, walking ? this.clock * 1.6 + (n.n & 3) * 0.25 : null, this.clock, n.n);
        if (n.act || n.carry) drawHeld(c, n.act, n.carry, ff.f === 'right' ? 1 : ff.f === 'left' ? -1 : 0, this.clock + (n.n & 7) * 0.13);
      });
    }

    // Ambient wildlife (wildlife.ts): grazing flocks, deer and rabbits, ducks, birds, lizards; faded out as a fight stages.
    this.drawWild(at, proj, cam, dt, up, sf);

    // The parked airship (airship.ts): it waits on the clear ground where it last set down.
    this.parkedHit = undefined;
    const parked = !this.flight && !this.inside ? this.game.world!.airship?.p : undefined;
    if (parked && angle(parked, p) * RADIUS < 60) {
      const ps = projQ(parked);
      if (ps) {
        const k = ps.k * 0.72;
        at(ps, k, () => airshipShadow(ctx, 0.15), 0.3);
        at(ps, k, () => {
          this.parkedHit = { x: ps.x, y: ps.y, k };
          ctx.translate(0, -30); drawDeck(ctx, this.displayAirship(1.1), false);
        });
      }
    }

    // [ports] The docked ship: it lies off its harbour until the party walks back and boards.
    const berth = !this.inside ? this.berthDraw() : null;
    if (berth && angle(berth, p) * RADIUS < 60) {
      const ps = projQ(berth);
      if (ps) at(ps, ps.k * 0.9, () => { shipBack(ctx, this.clock, false); shipFront(ctx, this.clock, false); });
    }

    // The party: four abreast in a loose V (never single file), squeezing into a 2x2 in narrow passes.
    const b = this.battle, d = this.defeat;
    if (!b) partyFrame(this.clock, g, null);
    if (this.moving) this.walkT += dt * (1 - 0.3 * this.climb) * strideRate(this.gapMul);   // [level-gap] a brisker step when the walk is sped up   // shorter, slower steps uphill
    if (pc) {
      const hs = cam.heroScale;
      if (this.flight) {
        const bs = proj(pc.x, pc.y);
        this.drawAirship(at, bs);
      } else if (this.boatT > 0.5) {
        // At sea (t373u): while a fight is staged the battle party stands in for the little crew, so
        // the boat and its riders fade out as the stage comes in and back in as it leaves. The battle
        // party stands on the vessel's own deck, drawn at the stage's size (deck.ts drawFightDeck).
        const bs = proj(pc.x, pc.y), spots = crewSpots(this.deck ?? this.deckScene(0), this.deckSpots);
        if (bs) for (let i = 0; i < 4; i++) this.heroAt[i] = { x: bs.x + spots[i].x * hs, y: bs.y + spots[i].y * hs, d: bs.d };
        const crew = b && this.peacefulView ? 0 : 1 - sf;
        if (crew > 0.01) this.drawBoat(at, bs, hs, crew);
        // Just after a fight: the battle party eases back toward its seats and fades as the boat returns.
        const fightDeck = (near: boolean) => { ctx.globalAlpha = sf; drawFightDeck(ctx, this.vessel, this.clock, this.light.night > 0.5, near); ctx.globalAlpha = 1; };
        if (!b && sf > 0.01 && bs) at({ x: 0, y: 0, d: bs.d }, 1, () => fightDeck(false), 0, true);
        if (!b && sf > 0.01 && bs) for (let i = 3; i >= 0; i--) {
          const ls = this.lastStage[i], seat = this.heroAt[i];
          if (!ls || !seat) continue;
          const spot = { d: bs.d, x: seat.x + (ls.x - seat.x) * sf, y: seat.y + (ls.y - seat.y) * sf };
          at(spot, hs + (HERO_SCALE - hs) * sf, () => {
            ctx.globalAlpha = sf;
            drawHero(ctx, g, i, null, 0);
            ctx.globalAlpha = 1;
          }, 0, true);
        }
        if (!b && sf > 0.01 && bs) at({ x: 0, y: 0, d: bs.d }, 1, () => fightDeck(true), 0, true);
      } else {
        // The loose camera (loosecam.ts): the party's body may face across or toward the screen. The
        // formation is laid out along the body's facing (rotated by beta from the camera's forward), and
        // the heroes show the matching back / side / front sprites (spriteFacing).
        const beta = this.bodyRel - (pose?.yaw ?? 0), cb = Math.cos(beta), sb = Math.sin(beta);
        const bfx = g3.fx * cb + g3.rx * sb, bfy = g3.fy * cb + g3.ry * sb, brx = g3.rx * cb - g3.fx * sb, bry = g3.ry * cb - g3.fy * sb;
        if (!b && !this.campScene.shown) this.partyFace = spriteFacing(beta, this.partyFace);
        const face = this.partyFace;
        const turnA = clamp(this.bodyUp ? this.relToBody(this.pos, this.heading) : Math.atan2(dot(this.heading, right), dot(this.heading, up)), -0.8, 0.8);
        this.updateRoom(dt, pc, Math.abs(turnA));
        // The line pivots a little toward the heading (the body catches up and it straightens again).
        const spots = formation(this.clock, this.room, turnA * 0.35, this.spots);
        (this.drift ??= new Drift(hash(g.seed, 0x5a, 3))).apply(spots, dt, this.moving, this.room);
        // Climbing, the party bunches up: a hero a tile ahead on a steep slope stood a whole ledge higher.
        // On a mountainside heroes a tile apart, ahead or beside, stand a whole ledge apart in height:
        // climbing, the party closes up into a tight single file along the trail (the way it walks).
        climbFile(spots, Math.min(1, Math.max(this.climb, this.steep) * 1.6));
        // Each hero walks round the trunks and rocks in its way on its own (sidestep.ts): a small
        // visual offset from its spot, looking ahead along the way the party walks. The party's
        // travel point, speed and arrival are untouched.
        const hd = chart.dir(this.heading), hl = Math.hypot(hd.x, hd.y) || 1, hx = hd.x / hl, hy = hd.y / hl;
        const { rx: arx, ry: ary } = this.camAxes;
        let hrx = arx - (arx * hx + ary * hy) * hx, hry = ary - (arx * hx + ary * hy) * hy;
        const hrl = Math.hypot(hrx, hry) || 1; hrx /= hrl; hry /= hrl;
        for (let i = 0; i < 4; i++) {
          const sp = spots[i], q = this.stepBase[i];
          q.x = pc.x + bfx * sp.fwd + brx * sp.lat; q.y = pc.y + bfy * sp.fwd + bry * sp.lat;
        }
        const obsNear = this.nearFeet(pc);
        // A group the party passes up: the heroes dodge round it (soft, contact.ts); touching it is a fight.
        const e = this.enemy;
        if (e && !e.left && !e.swat && this.passingUp(e) && e.chase?.outcome !== 'caught') for (const q of this.foeBodiesNow()) obsNear.push(q);
        const feetAt = this.sidestep.step(this.stepBase, hx, hy, hrx, hry, obsNear, dt, this.stepAt);
        this.stepAtT = this.clock;
        // 2026-12-11: the KO'd ride the sled (sled.ts) behind the rearmost haulers, not in the line.
        const sled = !d && !b ? sledPlan(vitalsOf(g).ko) : null;
        const haul: { x: number; y: number; d: number; k: number; dx: number; dy: number }[] = [];
        // 2026-12-12 (Todd: the sled ropes went right through trees when the two pullers passed either
        // side): the rearmost haulers, their ropes and the sled steer round trunks as ONE rigid crew
        // (haul.ts), one lane for all of it, narrowing in tight gaps, instead of each puller on its own.
        const pull = sled && sled.riders.length && sled.haulers.length ? sled.haulers.slice(-2) : [];
        if (pull.length) {
          const pose = this.haulRig.step(pull.map(i => this.stepBase[i]), pull.map(i => feetAt[i]), hx, hy, hrx, hry, obsNear, dt, sled!.riders.length, this.haulPose);
          pull.forEach((i, k) => {
            feetAt[i].x = pose.pullers[k].x; feetAt[i].y = pose.pullers[k].y;
            // A sled that ends hands the heroes back to their own stepping from where they stand.
            this.sidestep.off[i].x = feetAt[i].x - this.stepBase[i].x; this.sidestep.off[i].y = feetAt[i].y - this.stepBase[i].y;
          });
        } else this.haulRig.release();
        // Nobody walks on lava: the heroes, and the sled's front, keep to the party's side of its bank.
        this.lavaBank.hold(pull.length ? [...feetAt, this.haulPose.front] : feetAt, pc.x, pc.y, hx, hy, dt, this.lavaNear(pc), this.lavaAt);
        // Arrival (t400u): the heroes walk to their spots before the landmark, fixed in the world, and turn to it.
        const site = arr ? this.arrivalSite : null, gather = site ? arr!.gather : 0, mid = site ? chart.toChart(site.p) : null;
        const strolling = gather > 0.01 && gather < 0.99;
        if (strolling) this.walkT += dt;
        /** Which way a chart step points, from the view's own forward (rad, + = right). */
        const relOf = (dx: number, dy: number) => Math.atan2((g3.fx * dy - g3.fy * dx) / g3.det, (dx * g3.ry - dy * g3.rx) / g3.det);
        const partyBeta = beta, partyWay = face;
        for (let i = 3; i >= 0; i--) {
          let s = proj(feetAt[i].x, feetAt[i].y), beta = partyBeta, face = partyWay, strolls = false;
          const s0 = s ? { x: s.x, y: s.y } : null;
          const goal = s && gather > 0 && site!.spots[i] ? chart.toChart(site!.spots[i]!) : null;
          if (s && goal) {
            const dx = goal.x - feetAt[i].x, dy = goal.y - feetAt[i].y, x = feetAt[i].x + dx * gather, y = feetAt[i].y + dy * gather;
            s = proj(x, y) ?? s;
            strolls = strolling && Math.hypot(dx, dy) > 0.4;
            const back = arr!.leaving ? -1 : 1;
            if (strolls) beta = relOf(dx * back, dy * back);
            else if (mid && gather > 0.5) beta = relOf(mid.x - x, mid.y - y);
            face = this.arrivalFace[i] = spriteFacing(beta, this.arrivalFace[i]);
          }
          if (!s) continue;
          const fall = d && !d.respawned ? clamp((d.t - i * 0.15) / (FALL - 0.45), 0, 1) : 0;
          const rise = d && d.respawned ? clamp((d.t - FALL - DIM) / RISE, 0, 1) : 1;
          const still = d || this.resting || !(this.moving || strolls);
          // Idle: the hi-res idle frames breathe on their own; walking: the walk cycle; a win: the victory pose.
          setIdle(i, !!still && !fall);
          this.heroAt[i] = { x: s.x, y: s.y, d: s.d };
          if (b) continue;   // the fight draws them (drawBattleStage), easing out of these spots
          if (this.moving && this.climb > 0.2 && !still && this.grit.length < 40 && hash(i, Math.floor(this.clock * 20), 77) % 100 < 22 * this.climb) {
            const r = hash(i, Math.floor(this.clock * 50), 78), stone = r % 3 === 0;
            this.grit.push({ x: s.x + (r % 9) - 4, y: s.y - 1, vx: ((r >>> 4) % 11 - 5) * 3, vy: stone ? -18 - (r >>> 8) % 10 : -6 - (r >>> 8) % 6,
              t: 0, life: stone ? 0.5 : 0.8, c: stone ? '#6b5a48' : '#c9b89a', s: stone ? 1 : 2 });
          }
          // Just after a fight: walk back from the battle spots into formation, scale easing down.
          const ls = this.lastStage[i], k = ls ? sf : 0;
          const spot = k > 0 ? { d: s.d, x: s.x + (ls.x - s.x) * k, y: s.y + (ls.y - s.y) * k } : s;
          const hop = this.victoryT > 0 ? 1 : 0;   // GB-136: party.ts's victory dance does the hopping
          if (this.campScene.shown) { this.heroAt[i] = { x: spot.x, y: spot.y, d: spot.d }; continue; }   // GB-137: drawCampStage() draws them
          if (sled?.riders.includes(i)) continue;
          if (sled?.riders.length && (!pull.length || pull.includes(i))) haul.push({ x: spot.x, y: spot.y, d: spot.d, k: hs + (HERO_SCALE - hs) * k, dx: s0 ? spot.x - s0.x : 0, dy: s0 ? spot.y - s0.y : 0 });
          const size = hs + (HERO_SCALE - hs) * k;
          const paint = (c: CanvasRenderingContext2D) => drawHeroFacing(c, g, i, face, still || hop ? 0 : this.walkT + i * 0.031);
          // Its light this very frame, before its shadows are laid. Easing back from the fight's stage, its depth
          // is not yet its spot's: left out.
          const stance = (c: CanvasRenderingContext2D) => {
            if (fall) c.rotate(fall * (i % 2 ? 1.45 : -1.45));
            // Climbing: hunched into the slope a little (seen from behind, the shoulders drop).
            if (this.climb > 0.05 && !still) c.scale(1, 1 - 0.07 * this.climb);
          };
          findLights(null, c => { c.translate(Math.round(spot.x), Math.round(spot.y)); c.scale(size, size); stance(c); }, k > 0 ? undefined : spot.d, kind => handOut(kind, -beta) * 36 * size * spot.d / cam.f,
            c => drawHeroShadow(c, g, i, face, still || hop ? 0 : this.walkT + i * 0.031), 36 * size * spot.d / cam.f);
          at(spot, size, () => {
            ctx.globalAlpha = (1 - fall * 0.85) * rise;
            stance(ctx);
            // Wading (water.ts): the water line cuts the heroes off at the knees or the waist.
            const wl = this.wade > 0.03 && !fall && !hop ? waterLine(this.wade) : 0;
            if (wl) { ctx.save(); ctx.beginPath(); ctx.rect(-40, -90, 80, 90 - wl); ctx.clip(); }
            quietly(() => {
              if (lighting() && this.shadowLight) litSprite(ctx, this.shadowLight, g.heroes[i].job, paint);
              else paint(ctx);
            });
            if (wl) { ctx.restore(); wadeRing(ctx, this.clock, this.wade, this.moving, i, this.chart.tileAt(this.pos) === Tile.Quicksand); }
            ctx.globalAlpha = 1;
          }, 0, true, fall || this.wade > 0.03 ? undefined : c => drawHeroShadow(c, g, i, face, still || hop ? 0 : this.walkT + i * 0.031), true,
            { body: 'hero', job: g.heroes[i].job, height: 36, yaw: -beta, stride: still ? 0 : Math.sin(Math.floor((this.walkT+i*.031+i/11)*16)*Math.PI/4), lit: this.partyLv > 0 ? lightKindOf(g.heroes[i].job) : undefined });
        }
        if (sled && sled.riders.length && haul.length) {
          // The sled rides where the crew put it (chart point behind the pullers), moved as the pullers' own screen spots were (arrival, after a fight).
          const pf = pull.length ? proj(this.haulPose.front.x, this.haulPose.front.y) : null;
          const anchor = pf ? { x: pf.x + haul.reduce((t, h) => t + h.dx, 0) / haul.length, y: pf.y + haul.reduce((t, h) => t + h.dy, 0) / haul.length, d: pf.d } : null;
          this.drawSledBehind(at, haul, sled.riders, anchor);
        }
      }
      if (this.resting && !this.campScene.shown) at(projQ(walk(this.pos, this.look.yaw ? turn(this.pos, right, -this.look.yaw) : right, 1.6).p), cam.heroScale, () => camp(ctx), 0, false, c => camp(c));
    }
    // Town and castle walls between the camera and the party, faint round them (the see-through ellipse,
    // ground3d.ts nearStructs): drawn just behind the heroes, so they stay in full view.
    if (g3.frontBox.x1 > g3.frontBox.x0) objs.push({ d: cam.dp + 1.2, draw: () => this.blitHi(1, g3.frontPx, g3.frontBox, 0.35) });
    // [shadows] every standing sprite's shadow on the ground, under them all (not recording the lights: the party is drawn again for its own shadow)
    if (this.shadowLight && (this.casters.length || enhanced)) {
      const renderer = enhanced;
      let shaded = false;
      if (renderer) try {
        renderer.draw(ctx, { field: { g: g3, chart, cam, h0, structures: !hideStructures, cloud: this.weather.cloud, rain: this.weather.precip === 'snow' ? 0 : this.weather.wet, back: cam.dp - this.levelCamera.dp },
          // Each lantern and staff where it is this frame (findLights); a crew's or a fight's, drawn later, from the last.
          actors: this.casters, light: this.shadowLight, clock: this.clock, quality: Math.min(3, this.perf.lvl), lamps: (litPoints.length ? litPoints : this.lastLit).map(l => lampSpot(cam, l)) });
        shaded = true;
      } catch (err) { fallback(err); }
      if (!shaded) {
        this.shadowLayer ??= Object.assign(document.createElement('canvas'), { width: W * BASE, height: H * BASE });
        const light = this.shadowLight, layer = this.shadowLayer;
        quietly(() => drawShadows(ctx, layer, BASE, cam, light, this.casters, (c, a, z, d, keep, dS, bottom) => g3.clipOcc(c, a, z, d, keep, dS, bottom)));
      }
    }
    // The Starforge's smoke stands among the land's sprites; its light goes over the night (below).
    const seen = (x: number, y: number, d: number) => g3.occAt(x, d) > y - 1;
    for (const f of g3.fires) if (f.kind !== 'star') objs.push({ d: f.d, draw: () => drawForgeSmoke(ctx, f, this.clock, W, seen, this.perf.lvl >= 2) });
    objs.sort((a, c) => c.d - a.d).forEach(o => o.draw());
    if (this.shadowLight && this.perf.lvl<2 && lighting() && !WILD_STILL() && !b && !this.scout.up)
      canopyLight(ctx,this.casters,this.shadowLight,cam.dp,this.clock,this.weather.cloud);
    // Dust puffs and pebbles from the heroes' feet while they climb.
    if (this.grit.length) {
      for (const q of this.grit) {
        q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += (q.s === 1 ? 70 : 8) * dt;
        ctx.globalAlpha = Math.max(0, 1 - q.t / q.life) * 0.85;
        box(ctx, q.c, Math.round(q.x), Math.round(q.y), q.s, q.s);
      }
      ctx.globalAlpha = 1;
      this.grit = this.grit.filter(q => q.t < q.life);
    }
    for (const l of labels) if (!b && !this.overDeck(l.x, l.y)) drawNameLabel(ctx, PIXEL_FONT, l.name, l.x, l.y, l.a);
    if (!b) for (const t of tags) if (!this.overDeck(t.x, t.y)) drawTag(ctx, PIXEL_FONT, t.text, t.x, t.y, t.color, t.a * (1 - sf));
    if (this.scout.up) this.drawScout(cam, proj, up, h0);

    // Intended heading: a soft chevron on the ground ahead while the player steers (and briefly after),
    // and while a steer holds (steerhold.ts), fading as the hold runs out.
    const held = this.hold && !this.battle ? holdView(this.hold, this.pos, this.planet.spawn).frac : 0;
    if ((this.clock < this.manualUntil - IDLE_AUTOPILOT + 2.5 || held > 0) && !b && pc) {
      const fi = norm(cross(this.pole, p));
      const a = Math.atan2(dot(fi, right), dot(fi, up));
      ctx.globalAlpha = this.clock < this.manualUntil - IDLE_AUTOPILOT + 2.5 ? 0.85 : 0.3 + 0.45 * held;
      for (let k = 0; k < 3; k++) {
        const r = 2.4 + k * 0.6, s = proj(pc.x + g3.fx * Math.cos(a) * r + g3.rx * Math.sin(a) * r, pc.y + g3.fy * Math.cos(a) * r + g3.ry * Math.sin(a) * r);
        if (s && !this.overDeck(s.x, s.y)) box(ctx, '#fff6c2', Math.round(s.x) - 1, Math.round(s.y) - 1, 3, 2);
      }
      ctx.globalAlpha = 1;
    }
    this.drawWeather();
    this.drawPrecip(dt);
    this.nightSky.close(ctx);
    this.drawLight();
    this.nightSky.shine(ctx);   // after the tint: the night doesn't dull its own lights
    this.drawLavaGlow();
    drawForgeLight(ctx, g3.fires, this.clock, W, H, this.light.night, seen);
    const ash = b || this.inside ? 0 : ashShare(g.seed, p);
    if (ash > 0.05) drawForgeAsh(ctx, this.clock, W, H, ash);
    this.drawEmbers(dt, !!b);
    drawNightLamps(ctx, this.lamps, this.light, this.clock);
    for (let i = 0; i < this.wildGlows; i++) { const q = this.glows[i]; drawFireflies(ctx, q.x, q.y, q.k, this.clock, q.h, this.light.night, !!this.flight); }   // after the tint: they glow
    drawFlash(ctx, W, H, this.weather.flash);
    // Keep stage coordinates local to the party, including projectiles and spell effects.
    const distant = b || this.campScene.shown ? this.mini : null;
    if (distant) {
      ctx.save();
      ctx.translate(CX, distant.y);
      ctx.scale(distant.k, distant.k);
      ctx.translate(-CX, -stageFeet(0, 0).y);
      setMiniStage(ctx);
    }
    if (!b && this.campScene.shown && !this.inside) this.drawCampStage();
    if (b) {
      const pa = BIOMES[amb.a], pb = BIOMES[amb.b];
      this.drawBattleStage(b, `rgb(${mix(pa.turf, pb.turf, amb.k).join(',')})`, `rgb(${mix(pa.path, pb.path, amb.k).join(',')})`);
    }
    if (distant) { ctx.restore(); setMiniStage(null); }
    this.lastLit = litPoints.slice();
    setPartyLights(0, false);   // [lights] menus, portraits and other screens: no lanterns
    if (!this.peacefulView && arr && this.arrivalAt) drawTitleCard(ctx, PIXEL_FONT, arr.spec, this.arrivalAt.x, this.arrivalAt.y, arr.card, W, arr.reward);
    const em = arr && !b && sf <= 0 && !this.peacefulView ? arrivalEmote(arr) : null, who = em ? this.heroAt[em.hero] : null;
    if (em && who && !vitalsOf(g).ko[em.hero]) drawEmote(ctx, who.x, who.y - 34 * cam.heroScale - 4, em.text);
    this.drawMapGround(cam, up, h0);
    this.drawHp();
    this.drawTalk();
    this.drawVehicleScene();
    if (this.ripples.length) this.ripples = drawRipples(ctx, this.ripples, dt);
    this.drawOpening();
    this.drawFloats();
    this.liftFrame(dt);
  }

  /**
   * Ambient wildlife: tick the pool (only what is near the camera's view moves) and queue the sprites among
   * the other standing things, so terrain clips them and the night tint dims them. Fireflies are drawn
   * after the tint (they glow). Reduced motion: they stand still; struggling frames: half as many drawn.
   */
  private drawWild(at: (s: { d: number; x: number; y: number } | null, k: number, render: () => void, bias?: number, free?: boolean, cast?: (c: CanvasRenderingContext2D) => void, party?: boolean, rig?: Rig) => void,
    proj: (cx: number, cy: number, lift?: number) => { d: number; x: number; y: number; k: number } | null, cam: Cam, dt: number, up: V3, sf: number) {
    this.wildGlows = 0;
    if (sf > 0.98 || this.travel || !this.game.world) return;
    const ctx = this.ctx, chart = this.chart, p = this.viewP ?? this.pos, wild = this.wild, v = this.wildView;
    const face = faceOf(p), here = faceCoords(p, face), ahead = faceCoords(walk(p, up, 1).p, face);
    const fl = Math.hypot(ahead.a - here.a, ahead.b - here.b) || 1;
    v.face = face; v.x = here.a; v.y = here.b; v.fx = (ahead.a - here.a) / fl; v.fy = (ahead.b - here.b) / fl;
    v.far = cam.dp + PROP_END + 4; v.behind = cam.dp + 2; v.spread = 0.55;
    const night = this.light.night;
    if (!WILD_STILL()) wild.update(dt, v, night);
    const cap = this.perf.step >= 3 ? 30 : 60, alpha = 1 - sf;
    let drawn = 0;
    for (let i = 0; i < wild.pool.length && drawn < cap; i++) {
      const a = wild.pool[i];
      if (!a.live || a.state === 'hidden' || a.alpha <= 0.02) { this.wildX[i] = NaN; continue; }
      if (!wild.inView(v, a.face, a.x, a.y, 1)) { this.wildX[i] = NaN; continue; }
      const c = chart.toChart(fromFace(a.face, a.x, a.y));
      if (!c || c.x < 1 || c.y < 1 || c.x > WIN - 1 || c.y > WIN - 1) continue;
      const ground = proj(c.x, c.y);
      if (!ground) continue;
      const airborne = a.alt > 0.05 && a.kind !== 'firefly';
      const s = airborne ? proj(c.x, c.y, a.alt) : ground;
      if (!s || s.x < -30 || s.x > W + 30) continue;
      drawn++;
      // Facing from its motion on screen (a little dead band so standing ones do not flicker).
      const px = this.wildX[i];
      if (a.moving && px === px && !this.lookTurn && Math.abs(s.x - px) > 0.25) a.dir = s.x > px ? 1 : -1;
      this.wildX[i] = s.x;
      if (a.kind === 'firefly') {
        if (this.wildGlows < 8) { const q = this.glows[this.wildGlows] ?? (this.glows[this.wildGlows] = { x: 0, y: 0, k: 1, h: 0 }); q.x = s.x; q.y = s.y; q.k = Math.max(0.5, s.k); q.h = a.h; this.wildGlows++; }
        continue;
      }
      const k = s.k * (airborne ? 1.3 : 1), op = a.alpha * alpha;   // birds up high drawn a little larger so they read
      if (op <= 0.02) continue;
      const pose = wildPose(a, this.clock), variant = a.kind === 'cow' ? a.h & 1 : a.kind === 'deer' && a.m === 0 ? 1 : 0;
      const spr = wildSprite(a.kind, pose, variant);
      const hop = a.kind === 'rabbit' && (a.state === 'flee' || a.state === 'walk') ? -Math.abs(Math.sin(this.clock * 9 + a.m)) * 3
        : a.kind === 'duck' || a.kind === 'swan' ? Math.round(Math.sin(this.clock * 2.2 + a.m * 1.7) * 0.6) : 0;
      const sw = a.kind === 'cow' ? 14 : a.kind === 'deer' ? 11 : a.kind === 'sheep' ? 11 : a.kind === 'swan' ? 9 : 6;
      if (airborne) at({ d: ground.d, x: ground.x, y: ground.y }, ground.k * 0.85, () => { ctx.globalAlpha = op; wildShadow(ctx, a.kind === 'owl' ? 6 : 4, 0.18); ctx.globalAlpha = 1; });
      at(s, k, () => {
        ctx.globalAlpha = op;
        if (!airborne && a.kind !== 'duck' && a.kind !== 'swan') wildShadow(ctx, sw);
        if (a.dir < 0) ctx.scale(-1, 1);
        ctx.drawImage(spr, -WILD_OX, -WILD_OY + hop);
        ctx.globalAlpha = 1;
      }, 0, airborne, airborne ? undefined : c => { c.globalAlpha *= op; if (a.dir < 0) c.scale(-1, 1); c.drawImage(spr, -WILD_OX, -WILD_OY + hop); }, false,
        { body: 'beast', height: sw, width: sw*1.6, yaw: a.dir*Math.PI/2, stride: Math.sin(this.clock*9) });
    }
  }

  /**
   * Once a frame, before drawing: a logged bubble drawn last frame that is gone now (ran out, tapped
   * away, or someone else spoke) flies into the HUD tools' ⋯ button (main.ts), copied off the canvas
   * while last frame is still on it.
   */
  private flyToLog() {
    const said = this.said, now = this.inside ? this.inside.bubble : this.talk;
    if (!said || said === now) return;
    // Not across a change of scene (into or out of a town): the canvas no longer shows the bubble there.
    if (said.logged && this.saidRect && this.saidIn === this.inside && !this.dissolve && performance.now() - this.saidAt < 250) this.signals.talked?.(this.saidRect);
    this.said = null; this.saidRect = null;
  }

  /** [fieldtap] Where the traveller's head is on screen this frame (for the speech bubble). */
  private npcAt: { x: number; y: number } | null = null;

  /** [fieldtap] The traveller's speech bubble: their name, then what they say, kept on screen. */
  private drawTalk() {
    const t = this.talk;
    if (!t || this.battle) return;
    const ctx = this.ctx, lines = [t.name, ...t.lines];
    if (this.peacefulView) {
      // A small speech bubble at the speaker. The full exchange remains in the journal.
      if (this.npcAt) {
        const x = Math.round(this.npcAt.x), y = Math.round(this.npcAt.y);
        box(ctx, ink, x - 5, y - 7, 11, 7);
        box(ctx, '#fbf8ef', x - 4, y - 6, 9, 5);
        box(ctx, '#fbf8ef', x - 1, y - 1, 2, 2);
        for (const dx of [-2, 0, 2]) box(ctx, ink, x + dx, y - 4, 1, 1);
      }
      return;
    }
    ctx.save();
    ctx.globalAlpha = t.logged ? 1 : clamp(t.t / 0.4, 0, 1);
    ctx.font = `bold 7px ${PIXEL_FONT}`;
    const bw = Math.min(W - 8, Math.max(...lines.map(l => Math.ceil(ctx.measureText(l).width))) + 8), bh = lines.length * 8 + 6;
    const ax = Math.round(this.npcAt?.x ?? VIEW_X), ay = Math.round(this.npcAt?.y ?? 150);
    const bx = clamp(ax - Math.round(bw / 2), 4, W - 4 - bw), by = clamp(ay - bh - 4, 46, PARTY_Y - bh - 40);
    this.said = t; this.saidRect = { x: bx - 1, y: by - 1, w: bw + 2, h: bh + 2 }; this.saidAt = performance.now(); this.saidIn = this.inside;
    box(ctx, ink, bx - 1, by - 1, bw + 2, bh + 2);
    box(ctx, '#fbf8ef', bx, by, bw, bh);
    if (this.npcAt && ay > by + bh) {
      const tx = clamp(ax, bx + 3, bx + bw - 3);
      box(ctx, ink, tx - 2, by + bh + 1, 4, 1); box(ctx, ink, tx - 1, by + bh + 2, 2, 2);
      box(ctx, '#fbf8ef', tx - 1, by + bh, 2, 2);
    }
    ctx.textAlign = 'left';
    lines.forEach((l, k) => { ctx.fillStyle = k === 0 ? '#3c6cb8' : t.gift && k > lines.length - 1 - 3 && /gold/.test(l) ? '#9a6a10' : '#2a2438'; ctx.fillText(l, bx + 4, by + 9 + k * 8); });
    ctx.restore();
  }

  /** Free width around the party (1 open, 0 a one-tile pass), eased; turning squeezes the group in a little. */
  private updateRoom(dt: number, pc: { x: number; y: number }, turning: number) {
    const chart = this.chart, ax = this.camAxes;
    const px = Math.floor(pc.x), py = Math.floor(pc.y);
    const a0 = px >= 0 && py >= 0 && px < WIN && py < WIN ? chart.alt[py * WIN + px] : -1;
    const blockedAt = (lat: number, fwd: number) => {
      const x = Math.floor(pc.x + ax.fx * fwd + ax.rx * lat), y = Math.floor(pc.y + ax.fy * fwd + ax.ry * lat);
      if (x < 0 || y < 0 || x >= WIN || y >= WIN) return false;
      const t = chart.tiles[y * WIN + x];
      // A ledge or the rock wall beside a mountain trail (the next tier up or down) is no room either
      // (Todd 2026-12-12: two heroes stood on the grey rock and snow beside the thin trail).
      const ledge = a0 >= 0 && Math.abs(chart.alt[y * WIN + x] - a0) > (SLOPE_MAX * Math.hypot(lat, fwd) + 0.35) * 4;
      // On a mountain trail the heroes keep to the trail itself: the slope beside it is rock and snow.
      return BLOCKED[t] === 1 || (WATER[t] === 1 && !this.boat) || ledge || (mountainTrail && t !== Tile.Road);
    };
    let mountainTrail = false;
    if (a0 >= 0 && px > 0 && py > 0 && px < WIN - 1 && py < WIN - 1 && chart.tiles[py * WIN + px] === Tile.Road) {
      const k = py * WIN + px;
      const rise = Math.max(Math.abs(chart.alt[k + 1] - chart.alt[k - 1]), Math.abs(chart.alt[k + WIN] - chart.alt[k - WIN])) / 8;
      mountainTrail = rise > 0.45;
    }
    let room = 1;
    for (const fwd of [0.6, -0.4]) {
      if (blockedAt(-1.1, fwd) || blockedAt(1.1, fwd)) room = 0;
      else if (blockedAt(-2, fwd) || blockedAt(2, fwd)) room = Math.min(room, 0.45);
    }
    if (turning > 0.35) room = Math.min(room, 0.7);
    this.room += (room - this.room) * Math.min(1, dt * (room < this.room ? 4 : 1.5));
  }

  /**
   * Towns and castles past the chart for Ground3D's far pass (huge landmarks): the catalog's within
   * sight, each in its own tile axes. Lays out one more chunk of ground per frame for those not ready.
   */
  private farStructs(cam: Cam, p: V3, up: V3, right: V3): FarStruct[] {
    const seed = this.game.seed, out: FarStruct[] = [];
    if (this.clock - this.marksAt > 0.25 || !this.structPlaces.length) {
      const reach = (LANDMARK_VIEW + 200) / RADIUS, seen = SEA_VIEW / RADIUS;
      this.seaPlaces = this.chart.cachedPois().filter(q => this.hasSeaArt(q) && angle(q.p, p) < seen);
      const forge = isleDistance(seed, p) < FORGE_VIEW ? forgeParts(seed) : [];   // all its works, from much farther off
      this.structPlaces = [...placesOf(seed).filter(q => q.id !== STARFORGE_ID && hasStructure(q) && angle(q.p, p) < reach), ...forge]
        .sort((a, b) => angle(a.p, p) - angle(b.p, p));
    }
    const onChart = new Set((this.chart.structs ?? []).map(cs => cs.s.id));
    // One step (a chunk of raw terrain, ~10 ms on a desktop, or the layout itself) at a time, never
    // while a chart is building in the background, then a rest long enough that laying out far towns
    // takes ~15% of the time: a castle 900 tiles off is ready long before it comes into view.
    let budget = this.clock >= this.structNext && !this.chart.building && !this.walkChart.building ? 1 : 0;
    for (const q of [...this.structPlaces, ...this.seaPlaces]) {
      let s: Structure | null | undefined = peekStructure(seed, q.id);
      if (s === undefined) {
        if (budget <= 0) continue;
        budget--;
        const t0 = performance.now();
        s = SEA_KINDS.has(q.kind) ? seaStructure(seed, q as Poi) : structureStep(seed, q, 1);
        this.structNext = this.clock + clamp((performance.now() - t0) / 1000 * 6, 0.05, 1);
      }
      if (!s || onChart.has(s.id)) continue;
      const { bearing, d } = bearingOf(p, up, s.p);
      if (d > (s.kind === 'forge' ? FORGE_VIEW : LANDMARK_VIEW)) continue;
      let fr = this.structFrames.get(s.id);
      if (!fr) {
        const sc = (v: V3) => [v[0] * RADIUS, v[1] * RADIUS, v[2] * RADIUS] as V3;
        const a = fromFace(s.face, s.i, s.j + 0.5), b = fromFace(s.face, s.i + 1, s.j + 0.5);
        const c2 = fromFace(s.face, s.i + 0.5, s.j), d2 = fromFace(s.face, s.i + 0.5, s.j + 1);
        const ex = sc([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), ey = sc([d2[0] - c2[0], d2[1] - c2[1], d2[2] - c2[2]]);
        const g00 = dot(ex, ex), g01 = dot(ex, ey), g11 = dot(ey, ey);
        fr = { ex, ey, g00, g01, g11, det: g00 * g11 - g01 * g01 };
        if (this.structFrames.size > 64) this.structFrames.clear();
        this.structFrames.set(s.id, fr);
      }
      const F = fr;
      const loc = (w: V3) => { const a = dot(w, F.ex), b = dot(w, F.ey); return [(F.g11 * a - F.g01 * b) / F.det, (F.g00 * b - F.g01 * a) / F.det]; };
      const [fwx, fwy] = loc(up), [rtx, rty] = loc(right);
      const cd = d * Math.cos(bearing) + cam.dp, lat = d * Math.sin(bearing);
      out.push({ s, ox: -(fwx * cd + rtx * lat), oy: -(fwy * cd + rty * lat), fwx, fwy, rtx, rty, cd, lat });
    }
    return out;
  }

  /**
   * Far landmarks (castles, towers, wonders, peaks) from world data on and above the horizon
   * (design §3.2): they shrink with distance and grow on approach; a tap heads for them.
   */
  private queueLandmarks(objs: { d: number; draw: () => void }[], cam: Cam, p: V3, up: V3, h0: number, haze: number[]) {
    const ctx = this.ctx, g = this.game, g3 = this.g3;
    if (this.clock - this.marksAt > 0.25 || !this.markList) {
      this.marksAt = this.clock;
      this.markList = visibleLandmarks(g.seed, p, up);
      this.marksYaw = this.look.yaw;
    } else if (Math.abs(this.look.yaw - this.marksYaw) > 0.12) {   // looking round: the ones coming into view now
      this.markList = visibleLandmarks(g.seed, p, up);
      this.marksYaw = this.look.yaw;
    }
    this.marks = [];
    // Towns, ports, dungeons, towers and ruins past the near field (cached chunks, ~150 tiles):
    // small on the horizon, growing as the party nears; a tap heads there.
    if (!this.farPlaces || this.clock - this.marksAt < 0.001) {
      const chart = this.chart;
      this.farPlaces = chart.cachedPois().filter(q => {
        const c = chart.toChart(q.p);
        return !(c && c.x > 1 && c.y > 1 && c.x < WIN - 1 && c.y < WIN - 1) && q.kind !== 'castle' && q.kind !== 'wonder' && !hasStructure(q) && !this.hasSeaArt(q);
      }).map(q => ({ ...q, cx: 0, cy: 0 }));
    }
    for (const q of this.farPlaces) {
      if (this.shardTaken(q)) continue;
      const { bearing, d } = bearingOf(p, up, q.p);
      const cd = d * Math.cos(bearing) + cam.dp, lat = d * Math.sin(bearing);
      if (cd < 30 + cam.dp - 12 || d > 170 + (cam.dp - 12) * 2) continue;
      const x = colAt(cam, cd, lat);
      if (x < -20 || x > W + 20) continue;
      const gh = this.hf.sample(q.p)?.h ?? h0;
      const yb = rowAt(cam, cd, gh - h0);
      // Bigger toward the horizon (horizon.ts): a gentle fish-eye so far places still read.
      const k = pxAt(cam, cd) / PX_REF * 1.24 * PROP_K * landmarkBoost(cd, cam.dp + 48);
      const occ = g3.occAt(x, cd - 3);
      if (occ < yb - 30 * k) continue;
      const pal = this.planet.regions[q.region]?.palette ?? this.palette;
      const hz = 1 - Math.exp(-Math.max(0, cd - 16) / 420);
      this.marks.push({ lm: q, d: cd, box: { x: x - Math.max(4, 16 * k), y: yb - Math.max(6, 34 * k), w: Math.max(8, 32 * k), h: Math.max(6, 34 * k) } });
      if (this.scout.overlay > 0 && SCOUT_LABEL.has(q.kind)) this.scoutCands.push({ text: shownName(g, q), x, y: yb - Math.max(6, 34 * k) - 2, d: cd, prio: q.kind === 'landmark' ? 1 : 2, lm: q });
      const kk = Math.max(0.16, k);
      if (this.shadowLight) this.casters.push({ x, y: yb, d: cd, k: kk, clip: true, draw: c => poiSprite(c, q.kind as PoiKind, pal, this.clock, this.explorer.known(q.id), this.lmSpec(q)) });
      objs.push({ d: cd, draw: () => {
        ctx.save();
        if (occ < yb) { ctx.beginPath(); ctx.rect(0, 0, W, Math.ceil(occ)); ctx.clip(); }
        ctx.translate(Math.round(x), Math.round(yb));
        ctx.scale(Math.max(0.16, k), Math.max(0.16, k));
        // Distant places fade into the haze, so they sit in the same air as the far terrain.
        ctx.globalAlpha = 1 - hz * 0.6;
        poiSprite(ctx, q.kind as PoiKind, pal, this.clock, this.explorer.known(q.id), this.lmSpec(q));
        ctx.restore();
      } });
    }
    // Towns and castles drawn by the far pass: tap boxes and scout labels where they landed.
    for (const b of g3.farBoxes) {
      // On foot and from the airship the chart's 3D landmarks too (not in the catalog); near ones have their scout label from the near loop.
      const lm = !this.aboard ? this.chart.pois.find(x => x.id === b.id) : undefined;
      const q = placeById(g.seed, isForgePart(b.id) ? STARFORGE_ID : b.id) ?? this.seaPlaces.find(x => x.id === b.id) ?? lm;
      if (!q) continue;
      this.marks.push({ lm: q, d: b.d, box: { x: b.x0, y: b.y0, w: b.x1 - b.x0 + 1, h: (!this.aboard ? b.foot : b.y1) - b.y0 } });
      if (this.scout.overlay > 0 && !b.id.startsWith('forge:') && !(q === lm && g3.toCam(lm.cx, lm.cy).d <= cam.dp + 50)) this.scoutCands.push({ text: shownName(g, q), x: (b.x0 + b.x1) / 2, y: b.y0 - 2, d: b.d, prio: q.kind === 'castle' ? 1 : 2, lm: q });
    }
    for (const s of this.markList) {
      // Castles, ruins and cities are real structures now (the far pass draws them, or will once laid out).
      const real = placeById(g.seed, s.lm.id);
      if (real && hasStructure(real)) continue;
      const { bearing, d } = bearingOf(p, up, s.lm.p);
      const cd = d * Math.cos(bearing) + cam.dp, lat = d * Math.sin(bearing);
      if (cd < 8) continue;
      // Close enough to stand in the near field: its map sprite (a chart place) shows it instead.
      const c = this.chart.toChart(s.lm.p);
      if (c && c.x > 2 && c.y > 2 && c.x < WIN - 2 && c.y < WIN - 2 && cd < cam.dp + 48) continue;
      const x = colAt(cam, cd, lat);
      if (x < -40 || x > W + 40) continue;
      const gh = this.hf.sample(s.lm.p)?.h ?? h0;
      const yb = rowAt(cam, cd, gh - h0);
      const hpx = Math.max(4, s.lm.height * pxAt(cam, cd) * 0.62 * landmarkBoost(cd, cam.dp + 48));
      const w = hpx * (s.lm.kind === 'volcano' ? 1.4 : s.lm.kind === 'castle' ? 1.1 : s.lm.kind === 'peak' ? 1.0 : 0.6);
      const occ = g3.occAt(x, cd - 3);
      if (occ < yb - hpx) continue;
      // Haze, held back a little so the boosted silhouette still reads against the sky.
      const k = 0.8 * (1 - Math.exp(-Math.max(0, cd - 16) / 260));
      this.marks.push({ lm: s.lm, d: cd, box: { x: x - w / 2, y: yb - hpx, w, h: hpx } });
      if (this.scout.overlay > 0) this.scoutCands.push({ text: shownName(g, s.lm), x, y: yb - hpx - 2, d: cd, prio: 1, lm: s.lm });
      objs.push({ d: cd, draw: () => {
        ctx.save();
        if (occ < yb) { ctx.beginPath(); ctx.rect(0, 0, W, Math.ceil(occ)); ctx.clip(); }
        drawLandmark(ctx, s.lm.kind, Math.round(x), Math.round(yb), hpx, this.planet.regions[s.lm.region]?.palette ?? 0,
          (col, shade) => `rgb(${mix(col.map(v => clamp(v + shade, 0, 255)), haze, k).join(',')})`, this.clock);
        ctx.restore();
      } });
    }
  }

  /** The party walks (no ship, no airship under it). */
  private get onFoot() { return !this.aboard && !this.flight; }

  /**
   * Tap boxes of the places on the near ground (queueLandmarks boxes those past it). Under sail: the
   * sea's landmarks. On foot and from the airship: every place in view that the far pass has not boxed already, down to
   * where nearer ground hides it.
   */
  private markNear(cam: Cam, proj: (cx: number, cy: number) => { d: number; x: number; y: number; k: number } | null) {
    const g3 = this.g3, foot = !this.aboard, boxed = foot ? new Set(this.marks.map(m => (m.lm as { id?: string }).id)) : null;
    for (const poi of this.chart.pois) {
      if (foot ? boxed!.has(poi.id) : !SEA_MARKS.has(poi.kind) || this.shardTaken(poi)) continue;
      const s = proj(poi.cx, poi.cy);
      if (!s || (s.d > cam.dp + 50 && !(foot && g3.voxel.has(poi.id)))) continue;   // blocks are drawn farther out than sprites
      const st = foot ? peekStructure(this.game.seed, poi.id) ?? null : this.sculpture(poi);
      const pk = s.k * (poi.kind === 'wonder' ? 2 : 1.24) * PROP_K * (poi.kind === 'castle' ? CASTLE_NEAR_K : 1) * (this.arrival?.id === poi.id && !st ? this.arrival.scale : 1);
      let mx = 0, my = 0, R = foot ? st?.R ?? 0 : 0;
      const on = foot && st ? this.chart.structs.find(x => x.s === st) : undefined;
      if (st?.elems.length && (!foot || SEA_KINDS.has(poi.kind))) {   // an isle's sculpture stands to one side of its spot
        R = 0;
        for (const e of st.elems) { mx += e.cx / st.elems.length; my += e.cy / st.elems.length; }
        for (const e of st.elems) R = Math.max(R, Math.hypot(e.cx - mx, e.cy - my));
      } else if (on) { mx = on.ox - poi.cx; my = on.oy - poi.cy; }   // a town may be laid out off its spot
      const m = proj(poi.cx + mx, poi.cy + my) ?? s;
      // Not one abeam or off the screen: its box would be huge and take the taps that steer.
      if (m.d <= cam.dp || m.x <= 0 || m.x >= W) continue;
      const w = Math.max(28 * pk, 2 * R * pxAt(cam, m.d)), top = m.y - (st ? st.top * PX_REF * (foot ? m.k : s.k) : (this.lmSpec(poi)?.h ?? 32) * pk);
      let low = proj(poi.cx + mx - g3.fx * R, poi.cy + my - g3.fy * R)?.y ?? m.y;
      if (foot) {
        const c = g3.toCam(poi.cx + mx, poi.cy + my);
        if (Math.hypot(c.d - cam.dp, c.lat) < R) continue;   // the party is in it
        const front = on ? this.frontOf(on, cam) : null;
        if (front) low = front.y;
        // Only what stands before its nearest wall or tower hides it: they reach out past R.
        const occ = g3.occAt(m.x, (front?.d ?? m.d - R) - 1);
        if (occ <= top) continue;
        low = Math.min(low, occ);
      }
      this.marks.push({ lm: poi, d: m.d, box: { x: m.x - w / 2, y: top, w, h: low - top } });
    }
  }

  /** The nearest depth of a structure's walls and towers in view, and the lowest row any of them stands on (null: none in view). */
  private frontOf({ s, ox, oy }: Chart['structs'][number], cam: Cam) {
    const g3 = this.g3, o = g3.toCam(ox, oy), dep = (x: number, y: number) => Math.abs(g3.toCam(ox + x, oy + y).d - o.d);
    let d = Infinity, y = -Infinity;
    for (const e of s.elems) {
      if (e.open || e.z0 > 0) continue;
      const c = g3.toCam(ox + e.cx, oy + e.cy), n = c.d - (e.r > 0 ? e.r : e.hl * dep(e.ax, e.ay) + e.hw * dep(-e.ay, e.ax));
      if (n < 2) continue;
      const x = colAt(cam, c.d, c.lat);
      if (x < 0 || x > W) continue;
      d = Math.min(d, n); y = Math.max(y, rowAt(cam, n, e.base - this.h0));
    }
    return d < Infinity ? { d, y } : null;
  }

  /** The mark within a finger's width of a tap (fieldtap.ts), or undefined. */
  private fingerMark(marks: typeof this.marks, x: number, y: number, cssPerUnit: number, minCss?: number) {
    const hit = hitTest(marks.map(({ d, box }, k) => ({ kind: 'place' as const, id: `${k}`, x: box.x + box.w / 2, y: box.y + box.h, w: box.w, h: box.h, d })), x, y, cssPerUnit, minCss);
    return hit ? marks[+hit.id] : undefined;
  }

  /**
   * A tap in the view sends the party to a place or spot. A place (`place`: a landmark, town...) is a side trip: the
   * walk the party was on, or head to quest, goes on after it (side-trip.ts). A spot of open ground is a new walk, as the
   * Map's Walk there is. On foot, the walk it is on already (a story step's or errand's hold, armory, next places) stays as it is.
   */
  private tapWalk(id: string, name: string, p: V3, place = false) {
    if (this.onFoot && this.game.world!.dest?.id === id) { this.headToward(p, name, true); return; }
    if (place) { sideTrip(this.game.world!, { id, name, p }); this.headToward(p, name, true); }
    else this.walkTo(id, name, p);
    if (this.onFoot) this.signals.walkSet?.(place);
  }

  /** What to call a tapped place (known-names.ts: its name only once the party knows it). */
  private markName(q: { id?: string; kind?: string; name: string }) {
    return q.id && q.kind ? shownName(this.game, { id: q.id, kind: q.kind, name: q.name }) : q.name;
  }

  /** The ground point under screen (x, y) in the current view, or null (sky, the party's own spot). */
  private groundAt(x: number, y: number): V3 | null {
    const hit = this.g3.pick(x, y);
    const cam = this.camera;
    if (!hit || hit.d < cam.dp + 1) return null;
    const p = this.look.on ? this.viewP ?? this.pos : this.pos, up = tangent(p, this.viewUp), right = norm(cross(up, p));
    const u = hit.d - cam.dp, dist = Math.hypot(u, hit.lat), a = dist / RADIUS;
    const dir = norm([up[0] * u + right[0] * hit.lat, up[1] * u + right[1] * hit.lat, up[2] * u + right[2] * hit.lat]);
    return norm([p[0] * Math.cos(a) + dir[0] * Math.sin(a), p[1] * Math.cos(a) + dir[1] * Math.sin(a), p[2] * Math.cos(a) + dir[2] * Math.sin(a)]);
  }

  /**
   * A tap in the scout view (t419u): a labelled place walks there; open ground walks to that spot
   * (walk anywhere, atlas.ts: mountains and sea snap to the nearest walkable ground). Same
   * destination and route as a tap on the Map.
   */
  private scoutTap(x: number, y: number): boolean {
    this.scout.touch();
    const hits = this.marks.filter(({ box }) => x >= box.x - 4 && x <= box.x + box.w + 4 && y >= box.y - 4 && y <= box.y + box.h + 4);
    if (hits.length) {
      const m = hits.sort((a, b) => a.d - b.d)[0];
      if (this.flight) { this.airshipVisit(m.lm); return true; }
      this.tapWalk((m.lm as { id?: string }).id ?? spotId(m.lm.p), this.markName(m.lm), m.lm.p, true);
      return true;
    }
    if (y < 44) return false;
    if (this.flight) {
      if (!this.airshipTap(x, y)) return false;
      this.signals.sound('select');
      return true;
    }
    const q = this.groundAt(x, y);
    if (!q) return false;
    const spot = spotAt(this.game.seed, q, this.pos);
    if (!spot) return false;
    this.tapWalk(spotId(spot.p), spotName(spot), spot.p);
    this.signals.sound('select');
    return true;
  }

  /**
   * The scout view's overlays (t419u): the party's beacon, the dotted path to the destination,
   * floating labels for towns, landmarks and the destination, and the fade into the map.
   */
  private drawScout(cam: Cam, proj: (cx: number, cy: number, lift?: number) => { d: number; x: number; y: number } | null, up: V3, h0: number) {
    const ctx = this.ctx, sc = this.scout, ov = sc.overlay;
    this.drawScoutWay(cam, proj, up, h0, ov);
    if (ov > 0) {
      ctx.font = `bold 7px ${PIXEL_FONT}`;
      // Keep clear of the party's beacon.
      const feet = this.feetRow(cam), cands = this.scoutCands.filter(c => Math.abs(c.x - CX) > 26 || c.y < feet - 60 || c.y > feet + 12)
      const lab = layoutLabels(cands, t => Math.ceil(ctx.measureText(t).width), 9, W, 44)
        .filter(l => ![-0.5, 0, 0.5].some(k => this.overDeck(l.x + k * l.w, l.y - 3)));   // (where they end up) nor over the crew
      ctx.textAlign = 'center';
      for (const l of lab) {
        if (l.lm) this.labelMarks.push({ lm: l.lm as World['marks'][number]['lm'], d: l.d, box: { x: l.x - l.w / 2, y: l.y - 8, w: l.w, h: 13 } });
        ctx.globalAlpha = ov;
        box(ctx, 'rgba(20,16,32,0.78)', Math.round(l.x - l.w / 2), Math.round(l.y - 8), Math.round(l.w), 10);
        box(ctx, l.color ?? '#9ff0c8', Math.round(l.x) - 1, Math.round(l.y) + 2, 2, 3);
        ctx.fillStyle = l.color ?? '#fff6c2';
        ctx.fillText(l.text, Math.round(l.x), Math.round(l.y));
      }
      ctx.globalAlpha = 1;
    }
    this.drawScoutBeacon(cam, Math.min(1, sc.level * 1.5) * (1 - this.onDeck) * (1 - (this.arrival?.shot ? this.arrival.pose.w : 0)));
    // The look-around (lookout.ts): one hero at a time reacts to the view.
    const em = this.lookout ? lookoutEmote(this.lookout.t) : null;
    if (em) drawEmote(ctx, CX + (em.hero - 1.5) * 9 * cam.heroScale, this.feetRow(cam) - 30 * cam.heroScale - 4, em.text);
  }

  /** The dotted way to the destination. Without `proj` the ground is taken as flat (the map's terrain laid on it). */
  private drawScoutWay(cam: Cam, proj: ((cx: number, cy: number, lift?: number) => { d: number; x: number; y: number } | null) | null, up: V3, h0: number, ov: number) {
    const ctx = this.ctx, p = this.pos, view = this.viewP ?? p;
    /** Screen spot of any point on the planet: the chart near, the heightfield far. */
    const spotOf = (q: V3) => {
      const c = this.chart.toChart(q);
      if (proj && c && c.x > 1 && c.y > 1 && c.x < WIN - 1 && c.y < WIN - 1) return proj(c.x, c.y);
      const { bearing, d } = bearingOf(view, up, q);
      const cd = d * Math.cos(bearing) + cam.dp, lat = d * Math.sin(bearing);
      if (cd < 2) return null;
      const gh = proj ? this.hf.sample(q)?.h ?? h0 : h0;
      return { d: cd, x: colAt(cam, cd, lat), y: rowAt(cam, cd, gh - h0) };
    };
    const dest = this.lookingRound ? null : this.game.world!.dest;
    const { lift, scale } = this.airFrame();
    if (ov > 0 && dest) {
      // Dotted path: dots every few tiles along the way, marching toward the destination. [mountains-wide]
      // Along the planned way (the long route, round a range unless the pass is quicker), then straight on.
      // The route is painted after the party. Leave the airborne sprite clear of dots.
      const ship = this.flight && spotOf(p);
      const shipY = ship ? this.airRow(ship.y) - lift * scale : 0;
      const way = [...(this.wayAhead() ?? [p]), dest.p];
      const gap = Math.max(1.5, Math.min(cam.dp, 350) / 14), off = (this.clock * 3) % gap;
      ctx.globalAlpha = 0.9 * ov;
      let seg = 0, segAt = 0, segLen = angle(way[0], way[1]) * RADIUS;
      const along = (t: number): V3 | null => {
        while (t - segAt > segLen) { if (++seg >= way.length - 1) return null; segAt += segLen; segLen = angle(way[seg], way[seg + 1]) * RADIUS; }
        const a = way[seg], b = way[seg + 1];
        return segLen < 1e-6 ? a : walk(a, tangent(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]), t - segAt).p;
      };
      for (let t = 1.5 + off, n = 0; t < 1500 && n < 160; t += gap * (1 + t / 400), n++) {
        const q = along(t);
        if (!q) break;
        const s = spotOf(q);
        if (!s || s.y < 40 || s.y > H || s.x < 0 || s.x > W) continue;
        // (On deck the ship fills the screen: only its hull, crew and balloon hide the way.)
        if (ship && (this.onDeck >= 0.5 ? s.y < shipY - 66 * scale || this.overDeck(s.x, s.y)
          : Math.abs(s.x - ship.x) <= 125 * scale + 3 && s.y >= shipY - 212 * scale - 3 && s.y <= shipY + 42 * scale + 3)) continue;
        const r = s.d < cam.dp + 30 ? 2 : 1;
        box(ctx, ink, Math.round(s.x) - r, Math.round(s.y) - r, r * 2 + 1, r * 2 + 1);
        box(ctx, '#ffe066', Math.round(s.x) - r + 1, Math.round(s.y) - r + 1, r * 2 - 1, r * 2 - 1);
      }
      ctx.globalAlpha = 1;
      const ds = spotOf(dest.p);
      if (ds) this.scoutCands.push({ text: `▶ ${dest.name}`, x: ds.x, y: ds.y - 14, d: ds.d, prio: 3, color: '#ffe066' });
    }
  }

  /** The party from up high: a pulsing ring and a marker, so it stays easy to find. */
  private drawScoutBeacon(cam: Cam, k: number) {
    const ctx = this.ctx, { lift, scale } = this.airFrame(), feet = this.feetRow(cam);
    if (k > 0.05) {
      const pulse = 0.5 + 0.5 * Math.sin(this.clock * 4), r = 7 + pulse * 3;
      ctx.globalAlpha = k * (0.55 + 0.35 * pulse);
      ctx.strokeStyle = '#fff6c2'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(CX, (this.flight ? rowAt(cam, cam.dp, this.under - this.h0) : feet) - 1, r * 1.6, r * 0.6, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = k;
      const markerHeight = this.flight ? (212 + lift) * scale : 30 * cam.heroScale;
      const by = feet - markerHeight - 16 - Math.round(pulse * 2);
      box(ctx, ink, CX - 4, by - 1, 9, 6); box(ctx, '#ffe066', CX - 3, by, 7, 4);
      box(ctx, ink, CX - 2, by + 5, 5, 2); box(ctx, '#ffe066', CX - 1, by + 4, 3, 2);
      ctx.globalAlpha = 1;
    }
  }

  /**
   * On the way up to the map (mapfade.ts): the map's terrain laid on the ground under the same camera,
   * faded in over the world, with the way ahead and the party on top. False while no terrain is ready.
   */
  private drawMapGround(cam: Cam, up: V3, h0: number): boolean {
    const a = this.scout.fade, sheets = a > 0 ? this.signals.mapSheets?.() ?? [] : [];
    if (!sheets.length) return false;
    const ctx = this.ctx, w = W * BASE, h = H * BASE;
    if (!this.mapGround) {
      const el = document.createElement('canvas');
      el.width = w; el.height = h;
      const c = el.getContext('2d')!, img = c.createImageData(w, h);
      this.mapGround = { el, ctx: c, img, px: new Uint32Array(img.data.buffer) };
    }
    const m = this.mapGround;
    paintSheets(m.px, w, h, cam, this.viewP ?? this.pos, up, sheets);
    m.ctx.putImageData(m.img, 0, 0);
    ctx.globalAlpha = a;
    ctx.drawImage(m.el, 0, 0, W, H);
    ctx.globalAlpha = 1;
    this.drawScoutWay(cam, null, up, h0, a);
    this.drawScoutBeacon(cam, a);
    return true;
  }

  /** A tap on the view: the party walks to a landmark; open ground or the far lands set the heading there (design §3.2). */
  private tapView(x: number, y: number, cssPerUnit = 2, looking = false): boolean {
    // stageT: the view is still easing out of a fight, so the tap was meant for that fight.
    if (this.defeat || this.battle || this.stageT > 0 || this.travel) return false;
    const hitShip = this.parkedHit;
    if (hitShip && !this.flight && this.game.world!.airship && has(this.game.world!.vehicles, 'airship')) {
      const { k } = hitShip, dx = Math.abs(x - hitShip.x), h = hitShip.y - y;
      const pad = 12 / cssPerUnit;
      const balloon = Math.hypot(dx / (94 * k + pad), (h - 168 * k) / (53 * k + pad)) <= 1;
      const hull = dx <= 78 * k + pad && h >= -10 * k - pad && h <= 123 * k + pad;
      if (balloon || hull) return this.returnToAirship();
    }
    // On the deck: a tap on the ship lands right here, never at something hidden behind it.
    if (this.flight && this.overDeck(x, y)) { if (looking) return false; this.signals.sound('select'); this.airshipStop(this.pos); return true; }
    // [fieldtap] Monsters, travellers and chests first; anything else falls through as before.
    if (this.tapField(x, y, cssPerUnit, this.scout.up, looking)) return true;
    // Under sail the sea's landmarks answer a finger-sized tap and the ship goes there; the open water behind them only turns it.
    if (this.aboard) {
      const m = this.fingerMark(this.marks.filter(m => SEA_MARKS.has((m.lm as { kind?: string }).kind ?? '')), x, y, cssPerUnit);
      if (m) {
        const q = m.lm as { id?: string; p: V3; name: string };
        this.ripples.push({ x, y, t: 0, color: RING.place });
        this.headToward(q.p, this.markName(q), false, { to: true, sea: q.id });
        return true;
      }
    }
    // A tap on the party itself lets go of a held heading (steerhold.ts); on foot it never goes to a landmark behind it.
    const us = this.partyAt(), feet = us?.y ?? H, onParty = !!us && Math.abs(x - us.x) <= 26 && y >= feet - 34 && y <= feet + 14;
    const marks = onParty && this.onFoot && this.scout.level <= 0.5 ? [] : this.marks;
    // A place's name label, else the landmark right under the finger (the nearest one), else one a finger's width off (wider from the air).
    const m = (this.aboard ? [] : this.labelMarks).find(({ box }) => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h)
      ?? marks.filter(({ box }) => x >= box.x - 3 && x <= box.x + box.w + 3 && y >= box.y - 3 && y <= box.y + box.h + 3).sort((a, b) => a.d - b.d)[0]
      // (a tap on the airship itself lands right here: airshipTap)
      ?? (this.onFoot ? this.fingerMark(marks, x, y, cssPerUnit) : this.flight && !onParty ? this.fingerMark([...marks, ...this.labelMarks], x, y, cssPerUnit, AIR_TAP_CSS) : undefined);
    if (m && this.flight) {
      this.ripples.push({ x, y, t: 0, color: RING.place });
      this.signals.sound('select');
      this.airshipVisit(m.lm);
      return true;
    }
    if (m && this.onFoot) {
      this.ripples.push({ x, y, t: 0, color: RING.place });
      this.signals.sound('select');
      this.tapWalk((m.lm as { id?: string }).id ?? spotId(m.lm.p), this.markName(m.lm), m.lm.p, true);
      return true;
    }
    if (m) { this.headToward(m.lm.p, this.markName(m.lm), false, { to: true }); return true; }
    if (looking) return false;
    // Up high (t419u): a tap on the ground sets the walk target there, like a tap on the Map.
    if (this.scout.level > 0.5) return this.scoutTap(x, y);
    if (this.flight) return this.airshipTap(x, y);
    // Only the ground well above the party steers (taps on the party and the HUD band stay free).
    if (this.hold && onParty) return this.cancelSteerHold();
    if (y > feet - 34) return false;
    const hit = this.g3.pick(x, y);
    if (!hit || hit.d < this.camera.dp + 3) return false;
    const p = this.look.on ? this.viewP ?? this.pos : this.pos, up = tangent(p, this.viewUp), right = norm(cross(up, p));
    const u = hit.d - this.camera.dp, dist = Math.hypot(u, hit.lat), a = dist / RADIUS;
    const dir = norm([up[0] * u + right[0] * hit.lat, up[1] * u + right[1] * hit.lat, up[2] * u + right[2] * hit.lat]);
    const q = norm([p[0] * Math.cos(a) + dir[0] * Math.sin(a), p[1] * Math.cos(a) + dir[1] * Math.sin(a), p[2] * Math.cos(a) + dir[2] * Math.sin(a)]);
    const near = hit.x >= 0 && hit.y >= 0 && hit.x < WIN && hit.y < WIN;
    const t = near ? this.chart.tiles[Math.floor(hit.y) * WIN + Math.floor(hit.x)] : -1;
    const c = near ? null : this.hf.sample(q)?.c;
    const name = t >= 0
      ? (WATER[t] ? 'the water' : t === Tile.Mountain || t === Tile.Cliff || t === Tile.Snow ? 'the peaks' : t === Tile.Forest ? 'the forest' : t === Tile.Road ? 'the road' : 'over there')
      : c?.water ? 'the coast' : c?.mountain ? 'the peaks' : c?.forest ? 'the forest' : 'the far lands';
    this.headToward(q, name, !!this.game.world!.dest?.stop, {});
    return true;
  }

  /** The map's chest a landmark's reveal is opening now, if one is. */
  private hallChest() {
    const s = this.inside;
    return this.opening && !this.opening.p && s?.hall && s.plan.hall!.aim === 'chest' ? s.map.chests[0] : undefined;
  }

  /**
   * The treasure reveal's banner and fly-in (screen space). A chest that has no spot on the map (a
   * battle drop, a dungeon hoard) pops right in front of the party.
   */
  private drawOpening() {
    const o = this.opening;
    if (!o) return;
    if (!o.p || this.inside) {
      const ctx = this.ctx, c = this.hallChest(), cam = this.inside?.cam;
      ctx.save();
      // A landmark's own chest opens where it stands (the map's 0.5 size under IN_ZOOM), not mid-screen.
      if (c && cam) {
        ctx.translate((cam.ox + (c.x + 0.5) * TILE) * IN_ZOOM, (cam.oy + (c.y + 1) * TILE - 1 - this.liftAt(c.x, c.y)) * IN_ZOOM);
        ctx.scale(0.5 * IN_ZOOM, 0.5 * IN_ZOOM);
      } else ctx.translate(VIEW_X + 12, this.inside ? 168 : PARTY_Y - 18);
      this.treasureReveal.drawChest(ctx, o.tier);
      ctx.restore();
    }
    this.treasureReveal.drawOverlay(this.ctx);
  }

  /** ?skydebug: the sun, the antisolar point (where a rainbow centres) and the view, as compass bearings. */
  private drawSkyDebug(viewAz: number, bowA: number, f: number) {
    const ctx = this.ctx, s = this.sun, anti = (s.az + 180) % 360;
    const rel = ((anti - viewAz + 540) % 360) - 180, sunRel = ((s.az - viewAz + 540) % 360) - 180;
    const lines = [`view ${viewAz.toFixed(0)}  sun ${s.az.toFixed(0)} el ${s.elev.toFixed(1)}`,
      `anti ${anti.toFixed(0)} rel ${rel.toFixed(0)}  sun rel ${sunRel.toFixed(0)}`, `bow ${bowA.toFixed(2)}`];
    ctx.save();
    ctx.font = '6px monospace';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    lines.forEach((t, i) => {
      ctx.globalAlpha = 0.6; ctx.fillStyle = '#000'; ctx.fillRect(22, 70 + i * 8, ctx.measureText(t).width + 4, 8);
      ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.fillText(t, 24, 71 + i * 8);
    });
    // A compass tick along the top: where the antisolar point (A) and the sun (S) lie, if in view.
    const tick = (relDeg: number, c: string) => { if (Math.abs(relDeg) < 80) { const x = CX + f * Math.tan(relDeg * Math.PI / 180); if (x > -2 && x < W + 2) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), 98, 1, 8); } } };
    tick(rel, '#ff60ff'); tick(sunRel, '#ffff00');
    ctx.restore();
  }

  /** Signed angle (rad, + = right) of heading f at p from the camera's screen-up. */
  private relToView(p: V3, f: V3) {
    const u = tangent(p, this.viewUp), r = norm(cross(u, p));   // camUp is null until the first draw (a resume at sea, headless sims)
    return Math.atan2(dot(f, r), dot(f, u));
  }

  /** Signed angle (rad, + = right) of heading f at p from the party's body facing. */
  private relToBody(p: V3, f: V3) {
    const u = tangent(p, this.bodyUp ?? this.camUp ?? this.heading), r = norm(cross(u, p));
    return Math.atan2(dot(f, r), dot(f, u));
  }

  /** Signed angle (rad, + = right) of the party's body facing from the camera's screen-up (0 = seen from behind). */
  get bodyRel(): number {
    const p = this.pos;
    if (!this.camUp || !this.bodyUp) return 0;
    const a = this.relToView(p, tangent(p, this.bodyUp));
    return Number.isFinite(a) ? a : 0;
  }

  /** Screen "up" on the sphere: parallel-transported from the last frame (the party's heading at first). */
  private cameraUp(): V3 {
    const p = this.pos;
    let u = this.camUp ? tangent(p, this.camUp) : this.heading;
    if (!u.every(Number.isFinite) || Math.hypot(...u) < 0.5) u = this.heading;
    let b = this.bodyUp ? tangent(p, this.bodyUp) : u;
    if (!b.every(Number.isFinite) || Math.hypot(...b) < 0.5) b = u;
    const rot = (v: V3, r: V3, a: number) => tangent(p, [v[0] * Math.cos(a) + r[0] * Math.sin(a), v[1] * Math.cos(a) + r[1] * Math.sin(a), v[2] * Math.cos(a) + r[2] * Math.sin(a)]);
    // The party's body turns to face where it walks (the old camera law, facing.ts): a small drift eases
    // at up to 50°/s; a real turn (a foe or chest close beside or behind) swings round quickly. The
    // camera then follows the body loosely (loosecam.ts, Todd 2026-12-12): glances and quick turns
    // barely move it; a heading kept for a second or so and it sweeps round behind, at most 80°/s.
    // It still aims at the intended heading (never the meander) within FACE_LEAD of the body, so what
    // the party travels toward stands on the horizon (design §3.2).
    const dt = clamp(this.clock - this.camClock, 0, 0.1);
    this.camClock = this.clock;
    const fi = tangent(p, cross(this.pole, p)), fw = this.heading;
    // ...and the camera holds its view for the whole scene (zoom in, rest, zoom out), like a fight.
    if (!this.battle && !this.defeat && !this.arrival?.shot && !(!this.inside && this.campScene.shown) && fi.every(Number.isFinite)) {
      if (fw.every(Number.isFinite)) {
        const rb = norm(cross(b, p));
        b = rot(b, rb, camStep(Math.atan2(dot(fw, rb), dot(fw, b)), dt));
      }
      const r = norm(cross(u, p));
      const ai = Math.atan2(dot(fi, r), dot(fi, u));
      const a = camAim(Math.atan2(dot(b, r), dot(b, u)), ai);
      // Both vessels turn within the view while the chase camera catches up.
      const steered = this.clock - this.steerAt < 0.6;
      if (steered || Math.abs(a) < 0.5) this.turnUntil = 0;
      const step = this.clock < this.turnUntil ? 0 : looseStep(this.loose, a, dt, steered);
      u = rot(u, r, step);
    } else this.loose.v = 0;   // a fight, a rest or a defeat: the view holds still, and starts again from rest
    if (this.fightTurn && this.battle) {   // ...but turns a little at the start to where the foes have ground to stand on (groundFight)
      const a = Math.abs(this.fightTurn) < 0.003 ? this.fightTurn : this.fightTurn * Math.min(1, dt * 5);
      u = rot(u, norm(cross(u, p)), a); this.fightTurn -= a;
    }
    this.camUp = u;
    this.bodyUp = b;
    // The look-around (lookout.ts): the view pans off the road and back; the heading itself is kept.
    if (this.lookout && !this.campScene.shown) {
      const yaw = lookoutYaw(this.lookout.t, this.lookout.dur), r = norm(cross(u, p));
      return tangent(p, [u[0] * Math.cos(yaw) + r[0] * Math.sin(yaw), u[1] * Math.cos(yaw) + r[1] * Math.sin(yaw), u[2] * Math.cos(yaw) + r[2] * Math.sin(yaw)]);
    }
    return this.lookFrom(u);
  }

  /**
   * The heroes have just left the hometown (main.ts): stand still outside town for a few seconds
   * while the camera rises and looks round the horizon; no monster, chest or place until it ends,
   * and the first wild monster a little after that (lookout.ts).
   */
  lookAround(dur = LOOKOUT_SECONDS) {
    if (this.inside || this.battle) return;
    this.lookout = { t: 0, dur };
    this.enemy = null;
    this.treasure = null;
    this.nextEnemy = Math.max(this.nextEnemy, this.clock + dur + FIRST_FIGHT_DELAY);
    this.nextChest = Math.max(this.nextChest, this.clock + dur + 4);
  }
  /** True during the look-around beat. */
  get lookingAround() { return !!this.lookout; }

  private updateLookout(dt: number) {
    const l = this.lookout!;
    l.t += dt;
    this.moving = false;
    this.enemy = null;
    if (l.t >= l.dur) {
      this.lookout = null;
      this.scout.set('walk');
      this.nextEnemy = Math.max(this.nextEnemy, this.clock + FIRST_FIGHT_DELAY);
      return;
    }
    const high = lookoutHigh(l.t, l.dur);
    if (high && this.scout.goal < 1) this.scout.set('hill');
    else if (!high && this.scout.goal > 0) this.scout.set('walk');
    if (high) this.scout.touch();
  }

  /**
   * A battle plays out on a stage in front of the dimmed map (overworld and interiors alike).
   * [groups] Up to six foes stand at their own stage spots (projection.ts STAGE; a group at a fixed
   * 1x, foe-group.ts), each with its own HP bar, recoil and knockout; heroes at HERO_SCALE on the
   * arc (a lone foe) or the low line (a group). Everything sorts by feet so nothing hides another.
   */
  /** The boat with the little crew in it (overworld at sea), at `alpha` (faded out while a fight is staged). */
  private drawBoat(at: (s: { d: number; x: number; y: number } | null, k: number, render: () => void, bias?: number, free?: boolean, cast?: (c: CanvasRenderingContext2D) => void, party?: boolean, rig?: Rig, tall?: number) => void, bs: { d: number; x: number; y: number } | null, hs: number, alpha: number) {
    const ctx = this.ctx;
    at(bs, hs, () => {
      // Boarding and stepping off (boatT 0.5..1): the vessel rises from the water and fades in, and the
      // heroes hop between the waterline and their stations (deck.ts).
      ctx.globalAlpha = alpha;
      if (this.deck) drawDeck(ctx, this.deck);
      ctx.globalAlpha = 1;
    }, 0, true, undefined, false, undefined, 150);
  }

  private deckSpots: { x: number; y: number }[] = [];
  /** The deck scene, stepped with the update: the bow eased round to the heading (the view trails it), the sails to leeward of a steady east wind. */
  private deckScene(dt: number): DeckScene {
    const p = this.pos, g = this.game;
    const d = this.deck ??= { g, kind: this.vessel, yaw: 0, turn: 0, lee: 1, clock: 0, moving: false, night: false, roles: crewRoles(g.heroes.map(h => h.job)), aboard: 0 };
    const want = this.relToView(p, this.heading), toYaw = Number.isFinite(want) ? want : 0;
    if (this.flight) {
      // Take the short turn even when a waypoint crosses the camera's ±π seam.
      const delta = toYaw - d.yaw;
      d.yaw += clamp(Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.min(1, dt * 8), -3 * dt, 3 * dt);
      d.yaw = Math.atan2(Math.sin(d.yaw), Math.cos(d.yaw));
      d.kind = 'airship'; d.clock = this.clock; d.moving = this.moving; d.night = this.light.night > 0.5;
      d.aboard = 1; d.lee = 1; d.turn = Math.sin(delta);
      return d;
    }
    // (The short way round: looking around, the bow may point any way on the screen.)
    d.yaw = wrapRad(d.yaw + clamp(wrapRad(toYaw - d.yaw) * Math.min(1, dt * 5), -1.6 * dt, 1.6 * dt));
    d.turn += (clamp(wrapRad(d.yaw + this.look.yaw) * 2, -1, 1) - d.turn) * Math.min(1, dt * 4);
    const east = tangent(p, cross([0, 0, 1], p)), wind = Number.isFinite(east[0]) ? Math.sin(this.relToView(p, east) - toYaw) : 0;
    const side = Math.abs(wind) > 0.25 ? Math.sign(wind) : Math.sign(d.lee) || 1;
    d.lee += clamp(side - d.lee, -dt * 1.2, dt * 1.2);
    d.kind = this.vessel; d.g = g; d.clock = this.clock; d.moving = this.moving; d.night = this.light.night > 0.5; d.aboard = clamp((this.boatT - 0.5) * 2, 0, 1);
    return d;
  }

  private displayAirship(yaw: number): DeckScene {
    return { g: this.game, kind: 'airship', yaw, turn: 0, lee: 1, clock: this.clock, moving: false,
      night: this.light.night > 0.5, roles: crewRoles(this.game.heroes.map(h => h.job)), aboard: 1 };
  }

  /** How high above the ground the party's lights are (tiles): in the hand, or up on the airship's deck. */
  private lampHeight(cam: Cam) {
    if (!this.flight) return LAMP_H;
    return LAMP_H + this.airFrame().over / pxAt(cam, cam.dp);
  }

  /** 0..1: how far the player has zoomed in past the whole airship to stand on its deck. */
  private get onDeck() {
    if (!this.flight) return 0;
    const t = clamp(-this.zoom, 0, 1) * (1 - clamp(this.scout.level, 0, 1)) * this.flight.alt;
    return t * t * (3 - 2 * t);
  }
  /** Zoomed in on the deck, is this spot of the screen on the ship or its crew (and not the land behind them)? */
  private overDeck(x: number, y: number) {
    if (this.onDeck < 0.5) return false;
    const { lift, scale } = this.airFrame();
    return onShip(this.deck?.yaw ?? 0, (x - CX) / scale, (y - this.feetRow()) / scale + lift);
  }
  // Keep the full balloon in view until the player zooms in on the deck.
  // The ship climbs with the camera part of the way (AIR_CLIMB), so it shrinks far less than the land and its shadow.
  private airFrame() {
    const alt = this.flight?.alt ?? 0, level = Math.min(this.scout.level, LEVEL.high), climb = level * AIR_CLIMB * alt;
    // Sprite px it floats over its shadow.
    const float = Math.round(35 + (46 + 27 * climb) * alt);
    const cam = this.camera, near = scoutCamera(camAt(this.zoom), level - climb), hs = near.heroScale;
    const overview = Math.min(hs * 1.14, (PARTY_Y - 58) / (float + 212)), deck = this.onDeck;
    // On deck the row is set on the screen, whatever the altitude: the balloon extends above it.
    const scale = overview + (ON_DECK.scale - overview) * deck, rise = float * overview * (1 - deck) + (PARTY_Y - ON_DECK.y) * deck;
    return {
      lift: rise / scale, scale,
      /** Screen px the ship is over its shadow away from the deck view: how high its lamps are. */
      over: float * overview,
      shadowScale: overview * Math.sqrt(Math.min(1, pxAt(cam, cam.dp) / pxAt(near, near.dp))),   // (its true size would be a dot)
    };
  }
  /** Screen row under the ship's hull, given the ground's there: aloft it holds its own height over hills and valleys. */
  private airRow(ground: number) { return ground + (this.feetRow() - ground) * (this.flight?.alt ?? 0); }
  /** Tiles the ground under the ship may rise or fall before the ship has to climb or sink with it. */
  private airRoom(cam: Cam) { return this.flight ? AIR_ROOM * this.airFrame().over * this.flight.alt / (cam.vz * pxAt(cam, cam.dp)) : 0; }

  /** The airship in flight: its shadow on the ground under it, and the ship lifted by its height. */
  private drawAirship(at: (s: { d: number; x: number; y: number } | null, k: number, render: () => void, bias?: number, free?: boolean, cast?: (c: CanvasRenderingContext2D) => void, party?: boolean, rig?: Rig, tall?: number) => void, bs: { d: number; x: number; y: number } | null) {
    const fl = this.flight!, ctx = this.ctx;
    const { lift, scale, shadowScale } = this.airFrame();
    const scene = this.deck ?? this.deckScene(0), spots = crewSpots(scene, this.deckSpots);
    // The ship holds its row: a cliff passing underneath doesn't jolt it.
    const ground = bs;
    if (bs) bs = { ...bs, y: this.airRow(bs.y) };
    if (bs) for (let i = 0; i < 4; i++) {
      this.heroAt[i] = { x: bs.x + spots[i].x * scale, y: bs.y + (spots[i].y - lift) * scale, d: bs.d };
    }
    at(ground ? { ...ground, d: ground.d + 0.2 } : null, shadowScale, () => airshipShadow(ctx, fl.alt), 0, true);
    at(bs, scale, () => {
      ctx.translate(0, -lift);
      this.shipAt = ctx.getTransform?.() ?? null;
      drawDeck(ctx, scene);
    }, (bs?.d ?? 0) * this.onDeck, true, undefined, false, undefined, 212 + lift);   // on deck nothing on the land stands in front of it; looking up, the balloon still shows after the ground under it has gone
  }

  /**
   * GB-137: the campfire rest, drawn on the battle stage's screen space (like a fight on the map):
   * the heroes walk from their spots on the map to the ring round the fire, growing to the stage's
   * hero scale as the camera comes in, and back again when the rest ends.
   */
  private drawCampStage() {
    const ctx = this.ctx, sc = this.campScene, k = sc.k;
    const hs0 = this.peacefulView ? HERO_SCALE : this.camera.heroScale, z = hs0 + (HERO_SCALE - hs0) * k;
    const from = (i: number) => {
      const a = this.peacefulView ? null : this.heroAt[i];
      return a ? { x: (a.x - CAMP_AT.x) / z, y: (a.y - CAMP_AT.y) / z } : { x: (i - 1.5) * 14, y: 20 };
    };
    const layers = campLayers(ctx, this.game, sc, this.clock, from).sort((a, c) => a.y - c.y);
    for (const l of layers) {
      ctx.save();
      ctx.translate(CAMP_AT.x, CAMP_AT.y);
      ctx.scale(z, z);
      l.draw();
      ctx.restore();
    }
  }

  private drawBattleStage(b: Battle, floor: string, edge: string) {
    const ctx = this.ctx, g = this.game;
    // On the overworld the fight plays out right on the map (design §3.3): no dim, no floor; heroes
    // and foes ease from their map spots to their battle spots as the camera comes in.
    const seamless = !this.inside || !!this.inside.squad;
    const mini = !this.inside && this.peacefulView ? this.mini : null;   // its map spots, in stage px
    const k = !seamless ? 1 : !this.peacefulView ? this.stageK : mini ? ease01(this.fightT) : 1;
    const mapSpot = (q: { x: number; y: number }) => stagePx(q.x, q.y, mini);
    if (!seamless) {
      ctx.globalAlpha = 0.62;
      box(ctx, '#05040a', 0, 0, W, H);
      ctx.globalAlpha = 1;
      box(ctx, floor, 0, STAGE_TOP, W, STAGE_BOTTOM - STAGE_TOP);
      box(ctx, '#00000040', 0, STAGE_TOP, W, STAGE_BOTTOM - STAGE_TOP);
      box(ctx, edge, 0, STAGE_TOP - 4, W, 4);
      box(ctx, edge, 0, STAGE_BOTTOM, W, 2);
    }
    // [jobs] FF3 presentation on the stage (party.ts): half-circle formation, turn queue, step-outs,
    // fanned numbers, and the procedural spell casts (rune, dim, effect, zoom; docs §14).
    partyFrame(this.clock, g, b);
    // Seen from another side (fight-view.ts): every spot goes where the turned view sees it, and everyone turns with it.
    const view = seamless ? this.fightView : null, psi = view ? wrapRad(view.yaw) : 0;
    // Looked away from in Peaceful View: nothing of it is drawn, it goes on behind the camera.
    if (view && mini) {
      const on = (q: { x: number }) => { const x = CX + (q.x - CX) * mini.k; return x > -30 && x < W + 30; };
      if (!b.foes.some(m => { const q = stageFeet(m.side, m.fwd); return on(stageTo(view, q.x, q.y)); }) && ![0, 1, 2, 3].some(i => { const q = stageFeet(partySide(i), partyFwd(i, b)); return on(stageTo(view, q.x, q.y)); })) return;
    }
    const gpu = this.peacefulView ? null : lighting(), actors: Actor[] = [];
    const spell = gpu ? castScene(W,H) : null;
    const light: ShadowLight = spell || this.inside ? { kind:'lamp', ul:0, ud:0, len:0, a:.46 }
      : this.shadowLight ?? { kind:'sun', ul:.8, ud:.6, len:.72, a:.3 };
    setFightView(psi);
    spellUnder(ctx, W, H);
    // Afloat (Todd 2026-12-21: "they should still be inside the boat"): the fight is fought from the deck.
    const afloat = !this.inside && !this.flight && this.boatT > 0.5 ? this.vessel : null;
    const berth = afloat && view ? stageTo(view, berthAt(afloat).x, berthAt(afloat).y) : undefined;
    const fightDeck = (near: boolean) => {
      if (!afloat) return;
      ctx.save(); ctx.globalAlpha *= k;
      drawFightDeck(ctx, afloat, this.clock, this.light.night > 0.5, near, berth && { yaw: psi, ...berth });
      ctx.restore();
    };
    fightDeck(false);
    let deckY = -Infinity;
    const objs: { y: number; draw: () => void }[] = [], firstLight = litPoints.length;
    const grp = b.foes.length > 1;
    const beat = b.foe.boss && b.done > 0 ? b.done / VICTORY_BEAT : 1;
    b.foes.forEach((m, j) => {
      if (!foeVisible(b, j)) return;
      const spot = stageFeet(m.side, m.fwd), to = stageTo(view, spot.x, spot.y, this.fightSpots?.foes[j]?.rel);
      // From its spot on the map (or, with none, stepping in from a little way off).
      const met = this.foeFrom?.[j], from = met ? { ...mapSpot(met), k: met.k / (mini?.k ?? 1) } : { x: to.x, y: to.y - (this.fightSpots ? 8 : 26), k: 0.55 };
      const size = (this.fightSpots?.foes[j]?.k ?? 1) * to.k;
      const at = { x: Math.round(k >= 1 ? to.x : from.x + (to.x - from.x) * k), y: Math.round(k >= 1 ? to.y : from.y + (to.y - from.y) * k) };
      const fk = k >= 1 ? size : from.k + (size - from.k) * k;
      if (gpu && foeStanding(b,j)) actors.push({ ...at, k:fk, rig:{ ...monsterRig(m.look,this.clock), yaw: psi } });
      objs.push({ y: at.y, draw: () => {
        const up = foeStanding(b, j), size = m.look.size, bulk = bulkOf(m.look);
        ctx.save();
        ctx.translate(at.x, at.y);
        if (fk !== 1) ctx.scale(fk, fk);
        const half = Math.round((grp ? (size === 3 ? 26 : size === 2 ? 18 : 12) : 14) * bulk);
        if (up) box(ctx, '#00000040', -half, -1, half * 2, 3);
        ctx.save();
        foePose(ctx, b, j);   // its lunge, the recoil when struck, and its knockout
        if (j === 0) ctx.globalAlpha *= beat;
        if (gpu && lighting()) litSprite(ctx,light,-1,c=>foe(c,m.look,this.clock+j*.37,false,foeAct(b,j),psi));
        else foe(ctx, m.look, this.clock + j * 0.37, false, foeAct(b, j), psi);   // no white flash: recoil + sparks instead
        foeHits(ctx, b, j);
        ctx.restore();
        if (up) {
          const top = Math.round(foeBarY(size, grp, m.look.body) * bulk), bw = grp ? (size === 3 ? 32 : size === 2 ? 26 : 20) : 32;
          box(ctx, ink, -bw / 2, top, bw, grp ? 4 : 5);
          box(ctx, '#7a2f45', -bw / 2 + 1, top + 1, bw - 2, grp ? 2 : 3);
          const w = Math.ceil((bw - 2) * shownFoeHp(b, j) / m.max);
          if (w) box(ctx, b.foe.boss && j === 0 ? '#ff9a52' : '#9fe070', -bw / 2 + 1, top + 1, w, grp ? 2 : 3);
        }
        ctx.restore();
      } });
    });
    // Heroes: party.ts formation units mapped onto the stage (the arc, or the low line for groups).
    // Victory: every won fight ends with each hero's own dance (party.ts, GB-136), carried on as the camera eases out.
    for (let i = 0; i < 4; i++) {
      const spot = stageFeet(partySide(i), partyFwd(i, b)), { rise, rel } = afloat ? { rise: 0, rel: 0 } : this.heroLift(i, b);
      spot.y = Math.round(spot.y + rise);
      const place = (q: { x: number; y: number }) => afloat ? { k: 1, ...fightSpot(afloat, q.x, q.y, this.clock, berth && { yaw: psi, ...berth }) } : stageTo(view, q.x, q.y, rel);
      const to = place(spot);
      const from = this.heroAt[i] && mapSpot(this.heroAt[i]);
      const at = k >= 1 || !from ? { x: Math.round(to.x), y: Math.round(to.y) } : { x: Math.round(from.x + (to.x - from.x) * k), y: Math.round(from.y + (to.y - from.y) * k) };
      const k0 = this.inside ? 1 : this.camera.heroScale / (mini?.k ?? 1);
      deckY = Math.max(deckY, at.y);
      const hs1 = HERO_SCALE * to.k, hk = k >= 1 || !from ? hs1 : k0 + (hs1 - k0) * k;
      const job = g.heroes[i].job, held = this.partyLv > 0 && lanternState(i).at !== 'ground' ? lightKindOf(job) : undefined;
      if (gpu) actors.push({ ...at, k:hk, rig:{ body:'hero', height:36, job, yaw: psi, swing:shadowSwing(i), lit: held } });
      if (seamless) this.lastStage[i] = { x: at.x, y: at.y };
      // The lantern it put down stands by its home spot while it runs out and back.
      const home = partyHome(i), hs = stageFeet(home.side, home.fwd), lit = place({ x: hs.x, y: afloat ? hs.y : Math.round(hs.y + rise) }), lk = HERO_SCALE * lit.k;
      // Its light this very frame, in hand or standing on the ground: the shadows are laid before it is drawn.
      const feet = (p: { x: number; y: number }, s: number) => (c: CanvasRenderingContext2D) => { c.translate(p.x, p.y); c.scale(s, s); };
      findLights(ctx, feet(lit, lk), undefined, () => 0, c => drawLanternDown(c, i, this.clock), 36 * hk / 18);
      findLights(ctx, feet(at, hk), undefined, kind => handOut(kind) * 36 * hk / 18, c => probeHero(c, g, i, b, this.clock), 36 * hk / 18);
      objs.push({ y: lit.y - 0.5, draw: () => {
        ctx.save();
        ctx.translate(lit.x, lit.y);
        ctx.scale(lk, lk);
        quietly(() => drawLanternDown(ctx, i, this.clock));
        ctx.restore();
      } });
      objs.push({ y: at.y + 0.01 * i, draw: () => {
        ctx.save();
        ctx.translate(at.x, at.y);
        box(ctx, '#00000038', -9, -1, 18, 3);
        ctx.scale(hk, hk);
        quietly(() => {
          if (gpu && lighting()) litSprite(ctx,light,g.heroes[i].job,c => drawHero(c,g,i,b,this.clock));
          else drawHero(ctx, g, i, b, this.clock);
        });
        ctx.restore();
      } });
    }
    const flat = (at: { x: number; y: number }) => [{ x: (at.x - 90) / 18, y: LAMP_H, z: (at.y - 160) / 18 }];
    if (gpu) try {
      const m = logical(ctx);
      gpu.draw(ctx,{ battle:true, actors, light, clock:this.clock, quality:Math.min(3, this.perf.lvl), 
        lamps: spell ? flat(spell.ground) : litPoints.length > firstLight ? litPoints.slice(firstLight).map(l => stageLamp(m, l)) : flat({ x: 90, y: 225 }) });
    } catch (err) { fallback(err); }
    if (berth) objs.push({ y: deckY + 0.5, draw: () => fightDeck(true) });   // what swims on this side of the vessel is before it
    objs.sort((a, c) => a.y - c.y).forEach(o => o.draw());
    if (!berth) fightDeck(true);
    if (spell) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = .24*Math.sin(Math.PI*clamp(spell.t,0,1));
      const glow = ctx.createRadialGradient(spell.target.x,spell.target.y,0,spell.target.x,spell.target.y,72);
      glow.addColorStop(0,spell.plan.aura.color); glow.addColorStop(1,'transparent');
      ctx.fillStyle = glow; ctx.fillRect(0,0,W,H); ctx.restore();
    }
    spellOver(ctx, W, H);
    drawShots(ctx);
    if (!this.peacefulView) spellZoom(ctx, W, H);
    setFightView(0);
  }

  // ---- castles and dungeons (design §2.10) ------------------------------------------------

  /**
   * The interior action bar and its Leave button in logical canvas px (180x320), for as long as the
   * party is inside (null on the overworld). The bar is painted on the canvas, so the DOM overlay host
   * cannot measure it: main.ts converts these to screen px and registers them as blockers, so no
   * toast, card or banner ever lands on the bar or covers Leave (Todd 2026-12-13).
   */
  get barRects(): { bar: { x: number; y: number; w: number; h: number }; leave: { x: number; y: number; w: number; h: number } } | null {
    return this.inside ? { bar: { ...BAR }, leave: { ...LEAVE_BTN } } : null;
  }

  /** What the party is inside, for the HUD and modules (null on the overworld). */
  get interior() {
    const s = this.inside;
    return s ? { id: s.plan.id, kind: s.plan.kind, theme: s.plan.theme, name: s.plan.name, floor: s.floor, floors: s.plan.floors, atBoss: s.atBoss, offer: s.offer?.label ?? null } : null;
  }

  /**
   * Show these level-ups on the heroes (levelFloat.ts). Right after a won fight the victory dance and the
   * party's pause last as long. False while a fight or a scene has the screen: ask again later.
   */
  showLevelUps(ups: readonly LevelUp[]): boolean {
    if (this.battle || this.defeat || this.opening || this.vscene || this.chat) return false;
    this.levelUps = mergeLevelUps(this.levelUps, ups);
    this.levelAge = 0;
    if (this.victoryT > 0) {
      this.victoryT = LEVEL_SECS;
      this.pauseUntil = Math.max(this.pauseUntil, this.clock + LEVEL_SECS);
    }
    return true;
  }

  /** Hero i's head on the canvas: easing back from its battle spot, or a spot in a row when the heroes are not drawn one by one. */
  private headAt(i: number) {
    const s = this.heroAt[i], ls = this.lastStage[i], k = ls ? this.stageK : 0;
    if (!s || this.flight || (this.inside && !this.inside.squad)) return { x: 90 + (i - 1.5) * 26, y: 140 };
    const size = this.inside ? 1 : this.camera.heroScale;
    return { x: s.x + (k ? ls.x - s.x : 0) * k, y: s.y + (k ? ls.y - s.y : 0) * k - 32 * (size + (HERO_SCALE - size) * k) };
  }

  private ageFloats(dt: number) {
    if (this.levelUps.length && (this.levelAge += dt) >= LEVEL_SECS) this.levelUps = [];
    for (const f of this.rewardFloats) f.age += dt;
    this.rewardFloats = this.rewardFloats.filter(f => f.age < 1.4);
    for (const f of this.heroFloats) f.age += dt;
    this.heroFloats = this.heroFloats.filter(f => f.age < 0.9);
  }

  private progress() { return interiorProgress(this.game.world!, this.inside!.plan.id); }

  // ---- the Starforge (starforge-interior.ts) -------------------------------------------------
  private get inForge() { return this.inside?.plan.id === STARFORGE_ID; }
  /** How deep the party is, in floors of an ordinary dungeon: the forge's nine halls climb as its five floors did. */
  private depth() { const s = this.inside!; return this.inForge ? s.floor * 4 / (s.plan.floors - 1) : s.floor; }
  /** Whose creatures live in here: the land's own; in the Starforge, whatever land it stands in, the lava's. */
  private insideLand() { return this.inForge ? HOME.Ember : familyOf(this.planet.regions[this.inside!.plan.region]?.palette ?? 0); }
  private captainDown() { const r = this.progress(); return this.inForge ? !!((r.mf ?? 0) & 1 << this.inside!.floor) : !!r.m; }
  private bossDown() { const r = this.progress(); return this.inForge && r.rd !== undefined ? !!r.rb : !!r.b; }
  /**
   * Going into the Starforge again. Beaten, it is open for good: the first visit of a day is a new round (captains, an
   * echo of the Heart, the vault's chests), later ones that day a walk through quiet halls once the echo is beaten.
   */
  private forgeAgain(r: InteriorProgress, resume: boolean): boolean {
    const old = resetLayout(r, FORGE_REV);
    if (old) { r.f = 0; delete r.m; delete r.mf; delete r.lk; }
    if (r.b && !resume) {
      if (r.rd !== DAY()) { r.rd = DAY(); r.f = 0; delete r.mf; delete r.rb; delete r.lk; r.c[VAULT] = 0; }
      else if (r.rb) { r.f = 0; delete r.lk; }
    }
    return old;
  }

  private floorLabel(n = this.inside?.floor ?? 0) {
    if (this.inForge) return `Hall ${n + 1}`;
    return this.inside?.plan.theme === 'tower' ? `F${n + 1}` : `B${n + 1}`;
  }

  private bossName() {
    const s = this.inside!, c = s.plan.castle;
    if (s.plan.theme === 'haunted' && c) return `The Fallen ${c.title} ${c.ruler}`;
    if (s.plan.id === STARFORGE_ID) return this.progress().rd !== undefined && !this.progress().rb ? `Echo of ${STARFORGE_BOSS}` : STARFORGE_BOSS;
    const info = REGIONS[familyOf(this.planet.regions[s.plan.region]?.palette ?? 0)];
    return `${foeName(info.boss)} of ${s.plan.name.replace(/^The /, 'the ')}`;
  }

  private bossLook(kind: 'mini' | 'boss'): MonsterLook {
    const s = this.inside!, pal = this.insideLand(), info = REGIONS[pal];
    const h = hashId(s.plan.id);
    if (kind === 'boss' && this.inForge) return { archetype: info.boss, hue: 8, size: 3, seed: h };
    if (kind === 'boss') return { archetype: info.boss, hue: (info.hue[0] + 180) % 360, size: 3, seed: h };
    // [t416u] a dungeon's captains are locals of its land
    const m = memberOf(pal, h ^ (this.inForge ? Math.imul(s.floor, 0x9e3779b1) : 0), h ^ s.floor);
    return m ? { ...m.look, size: 2 } : { archetype: info.roster[0], hue: info.hue[0], size: 2, seed: h ^ s.floor };
  }

  /** Encounter level inside (economy.dungeonLevel): threat x1.07 per floor; mini/boss at the entrance's threat. */
  private interiorLevel(kind: 'normal' | 'mini' | 'boss' = 'normal') {
    const s = this.inside!;
    return dungeonLevel(s.plan.level, partyPower(this.game), this.depth(), kind);
  }

  /** Walk into a castle or dungeon. Returns false when there is nothing to enter (or it is cleared). */
  private planFor(q: PoiRef) {
    const g = this.game;
    const castle = q.kind === 'castle' || q.kind === 'ruins' ? placeById(g.seed, q.id)?.castle ?? castleOf(g.seed, q.region) : null;
    return { castle, plan: planInterior(g.seed, q, danger(g.seed, q.p, this.planet.spawn), familyOf(this.planet.regions[q.region]?.palette ?? this.palette), castle, placeById(g.seed, q.id)?.tier) };
  }

  // ---- quest interiors (quest-visit.ts) ------------------------------------------------------

  /** Clock time until which quest steps complete the old way (just arrived by fast travel). */
  private fastGateUntil = -1;

  /** Live quest steps this place answers (none while a fast-travel arrival settles). */
  private questCallsAt(id: string): QuestCall[] {
    if (this.clock < this.fastGateUntil) return [];
    try { return this.interiorHooks.questCalls?.(id) ?? []; } catch (err) { console.error('quest calls failed', err); return []; }
  }

  /** The place behind an id: a catalog place, or a chart landmark (`face:cx:cy:k`). */
  private poiById(id: string): PoiRef | null {
    const pl = placeById(this.game.seed, id);
    if (pl) return { id: pl.id, kind: pl.kind as PoiKind, name: pl.name, region: pl.region, p: pl.p };
    const cave = caveById(this.game.seed, id);
    if (cave) return { id, kind: cave.kind, name: cave.name, region: cave.region, p: cave.p };
    const m = /^(\d+):(\d+):(\d+):\d+$/.exec(id);
    if (!m) return null;
    try {
      const q = this.chart.chunk(+m[1], +m[2], +m[3]).pois.find(x => x.id === id);
      return q ? { id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p } : null;
    } catch { return null; }
  }

  /**
   * Whether a live quest step at this place completes inside it (quests/engine.ts holds back its
   * overworld completion on this): the place has an interior and no fast travel just landed there.
   */
  questGate(id: string): boolean {
    if (this.clock < this.fastGateUntil) return false;
    return this.hasInterior(id);
  }
  private hasInterior(id: string): boolean {
    let has = this.gateMemo.get(id);
    if (has === undefined) {
      const q = this.poiById(id);
      has = !!q && this.planFor(q).plan !== null;
      if (this.gateMemo.size > 64) this.gateMemo.clear();
      this.gateMemo.set(id, has);
    }
    return has;
  }

  /**
   * Todd 2026-12-16: standing in a town, port or castle on the overworld (just arrived, or just walked
   * out with Leave), a clear way back inside: main.ts shows "Enter <name>" above the tabs while this is set.
   * At the gate of a dungeon not cleared yet, and of the Starforge always, the same (Todd 2026-12-28).
   */
  get door(): { id: string; name: string } | null {
    const q = this.townHere ?? this.gateHere;
    if (!q || this.inside || this.battle || this.travel || this.defeat || this.flight || this.boat || this.vscene || this.opening || this.resting) return null;
    return this.hasInterior(q.id) ? { id: q.id, name: q.name } : null;
  }

  /** The Enter button: walk in now (no wait for the next visit). */
  enterDoor(): boolean {
    const q = this.door && (this.townHere ?? this.gateHere);
    if (!q || !this.enterInterior(q)) return false;
    this.lastTownVisit = this.clock;
    return true;
  }
  /** Whether a place has an interior never changes: remembered per id (no chunk regeneration per tick). */
  private gateMemo = new Map<string, boolean>();

  /** Walk in at the door of a place a live quest step points at (within QUEST_DOOR tiles). */
  private questDoor() {
    if (this.inside || this.battle || this.travel || this.defeat || this.flight || this.boat || this.vscene || this.foeBlocksEntry || this.opening || this.resting) return;
    let list: { id: string; p: V3 }[] = [];
    try { list = this.interiorHooks.questTargets?.() ?? []; } catch { return; }
    for (const t of list) {
      if (!Array.isArray(t.p) || angle(this.pos, t.p) * RADIUS > QUEST_DOOR) continue;
      if (!this.questCallsAt(t.id).length) continue;
      this.firstVisit(t.id);
      const q = this.poiById(t.id);
      if (q && (this.inside || this.enterInterior(q))) return;
    }
  }

  /**
   * The contact is reached (or the visit is cut short): the quest steps complete here, with a small
   * reward moment (the engine's toast, a chime, a float and a note in the action bar). The visit
   * then wraps up: out of a town, castle or site; on into a dungeon not yet cleared.
   */
  private questReached(leaving = false) {
    const s = this.inside, qv = s?.quest;
    if (!s || !qv || qv.done) return;
    qv.done = true;
    let done: QuestCall[] = [];
    try { done = this.interiorHooks.questArrive?.(s.plan.id) ?? []; } catch (err) { console.error('quest arrive failed', err); }
    const call = done[0] ?? qv.calls[0];
    // Town life: a quest done here raises the place's reputation; the town talks about it.
    this.game.world!.lastQuest = call.title;
    this.gainRep(REP_GAIN.quest, 'quest');
    if (s.life) s.life.ctx.lastQuest = call.title;
    this.signals.sound('victory');
    this.rewardFloats.push({ text: 'Quest!', color: '#ffe066', age: 0, x: 0, y: 0 });
    s.note = { text: `${call.label}: done!`, t: 4 };
    // A big castle: the report is in, and the keep is open to explore (its own time budget). A town: now the party
    // sees the town (Todd 2026-12-28), all of it the first time. Elsewhere, out soon.
    if (s.plan.kind === 'town' && !leaving && partyLevel(this.game) >= 2) { this.calledHome = 0; this.planTour(s, false); }
    else if (!s.map.keep) s.visitMax = Math.min(s.visitMax, s.time + 6);
    this.signals.save();
  }

  /** One of the quest's people was reached (or tapped): their line, and what they do. False if not one of them. */
  private questTalk(i: number): boolean {
    const s = this.inside!, qv = s.quest!, g = this.game, npc = s.map.npcs[i];
    if (!npc || (i !== qv.contact && i !== qv.local && i !== qv.extra)) return false;
    if (!qv.talked.includes(i)) qv.talked.push(i);
    const h = hash(g.seed, hashId(s.plan.id), i * 7 + qv.talked.length);
    const say = (line: string, t: number) => { s.bubble = { at: npc.at, lines: wrap(line, 27, 5), t }; s.wait = t; this.heard(npc.name, npc.role, [line]); };
    this.events.emit('npc_met', { castleId: s.plan.id, role: npc.role, name: npc.name });
    if (i === qv.contact) {
      if (qv.done) { say('Safe roads, friends. Come back and tell me how it went!', 2.4); return true; }
      say(contactLine(qv.calls.find(c => c.story) ?? qv.calls[0], s.plan.name, h), 3.6);
      this.questReached();
      this.claimInside();
    } else if (i === qv.local) say(this.localLine(npc), 3.6);
    else if (qv.extraRole === 'healer') {
      if ((g.hp ?? 1) < 1) this.heroFloats.push({ text: 'HP full', color: '#9ff0c8', age: 0, x: 0, y: 0 });
      restoreParty(g, { revive: true }); this.jobs.load(g); this.resting = false;
      this.signals.sound('heal');
      say(HEALER_LINES[h % HEALER_LINES.length], 2.4);
    } else say(MERCHANT_LINES[h % MERCHANT_LINES.length], 2.6);
    return true;
  }

  /** What the local knows: a place not yet heard of (added to the Map, once a day here), else a real place nearby. */
  private localLine(npc: { name: string }): string {
    const s = this.inside!, g = this.game, w = g.world!, from = s.poi.p, day = DAY();
    const rec = interiorProgress(w, s.plan.id);
    if (rec.r !== day) {
      const [q] = this.revealRumours(from, 1, npc.name);
      if (q) {
        rec.r = day;
        // The bubble says it; the action bar notes the Map (no big panel over the scene).
        s.note = { text: `${q.name} added to the Map`, t: 4 };
        this.signals.sound('region');
        return this.rumourText(q, from);
      }
    }
    const near = placesOf(g.seed).filter(q => q.id !== s.plan.id && q.id !== STARFORGE_ID && angle(q.p, from) * RADIUS > 4)
      .map(q => ({ q, d: angle(q.p, from) })).sort((a, b) => a.d - b.d).slice(0, 4);
    const q = near[hash(g.seed, hashId(npc.name), day) % Math.max(1, near.length)]?.q;
    const ctx = this.talkContext();
    return q ? this.hear(this.rumourText(q, from), [q]) : this.hear(villagerLine(g.seed, hashId(s.plan.id), 0, day, ctx), ctx.places);
  }

  /** Walk into a castle or dungeon. Returns false when there is nothing to enter (or it is cleared). */
  private enterInterior(q: PoiRef, floor?: number, resume = false): boolean {
    const g = this.game, w = g.world!;
    const { castle, plan } = this.planFor(q);
    if (!plan) return false;
    const calls = this.questCallsAt(q.id);
    // Shrines and open-air landmarks are entered only for a quest; a landmark with an inside, to claim it as well.
    const claimed = this.hallClaimed(q.id);
    if (plan.kind === 'site' && !calls.length && (!plan.hall || claimed)) return false;
    if (plan.hall && !claimed && !resume && this.hallArrival(q)) return false;
    // A quest visit counts as this place's visit: no second, ordinary visit on the way back out.
    if (calls.length) this.lastTownVisit = this.clock;
    // t381u: an armory town: its armory building, visited first; walking in counts as visiting it.
    const arm = plan.kind === 'town' ? armoryAt(g.seed, q.id) : null;
    if (arm) plan.armory = arm.tier;
    const first = !w.interiors?.[q.id];
    const prog = interiorProgress(w, q.id);
    // A cleared dungeon is entered again only for a quest step (the contact waits on the first floor); the Starforge always.
    const forge = q.id === STARFORGE_ID;
    if (plan.kind === 'dungeon' && prog.b && !calls.length && !forge) return false;
    const only = plan.kind === 'dungeon' && !!prog.b && !forge;
    if (forge && this.forgeAgain(prog, resume)) floor = 0;
    const entry = { p: w.p, f: w.f };
    if (!resume) this.snapshot();
    this.enemy = null; this.treasure = null; this.path = []; this.resting = false; this.battle = null; this.folk.clear(); this.talk = null; this.wildOf?.clear();
    this.heroFloats = []; this.rewardFloats = [];   // the overworld's own labels stay out there
    const at = { x: 0, y: 0 };
    // (A landmark on a steered course is a stop on the way: the course is taken up again after, unless it led here.)
    if (this.hold && (!plan.hall || this.hold.to && angle(this.hold.to, q.p) * RADIUS < HOLD_ARRIVE)) this.endHold(`went into ${plan.name}`);
    // Indoors no frame of the overworld eases a look around back: it ends here, not after coming out.
    if (this.deck && this.look.yaw) this.deck.yaw = wrapRad(this.deck.yaw + this.look.yaw);
    this.look.drop(); this.lookTurn = false;
    this.inside = {
      plan, floor: 0, map: null as unknown as Floor, art: null as unknown as HTMLCanvasElement,
      x: 0, y: 0, cell: at, route: [], trail: null, goal: null, stepIn: 0, fade: { kind: 'in', t: 0 },
      atBoss: false, bossWait: 0, bossSeen: false, stop: 0, wait: 0, offer: null,
      advance: true, talkTo: null, bubble: null, time: 0, cam: { ox: 0, oy: 0 }, mates: null, regroup: null, stay: null, visitMax: TOWN_VISIT_MAX,
      roofs: null, camX: 0, camY: 0, follow: followAt(0, 0), note: null, squad: null, goalT: 0, view: { ox: 0, oy: 0, z: 1, px: 0, py: 0, zk: 1 },
      poi: { id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p }, entry,
      quest: calls.length ? { calls, floor: -1, contact: -1, local: -1, extra: -1, extraRole: null, order: [], talked: [], done: false, only } : null,
      life: null,
      hall: plan.hall ? { done: claimed } : null,
      unclaimed: !plan.hall && CLAIM_INSIDE.has(q.kind) && !this.explorer.known(q.id),
    };
    if (w.hall?.id === q.id && !w.hall.due) w.hall = undefined;   // taken up again
    if (this.arrivedAt?.id === q.id) this.arrivedAt = null;   // in: nothing left to keep in mind at its door
    w.inside = { ...this.inside.poi, floor: 0, entry };
    // Reached (Todd 2026-12-13): the walk to this place ends at its door, and the banner with it.
    if (w.dest?.id === q.id) { this.decide('dest', `into ${q.name}: walk there done`); this.advanceDest(w.dest); }
    this.nearGoal = null;
    this.loadFloor(only ? 0 : Math.min(plan.floors - 1, floor ?? prog.f ?? 0));
    // 2026-12-11 (FF rules): walking into a town or castle, the church raises the fallen and the inn heals; the shop restocks potions.
    if (!resume && (plan.kind === 'town' || plan.kind === 'castle')) this.townCare(q.name);
    // Town life: the first visit of the day here is worth a point of reputation.
    if (!resume && (plan.kind === 'town' || plan.kind === 'castle')) this.gainRep(REP_GAIN.visit, 'visit');
    if (!resume) {
      if (plan.hall) {
        this.inside.note = { text: `${THEMES[plan.theme].label} · ${calls[0]?.label ?? (claimed ? 'a quiet visit' : aimText(plan.hall, 0, this.inside.map.hall!.rooms.length))}`, t: ARRIVAL_NOTE_S };
      } else if (plan.kind === 'site') {
        this.signals.toast({ title: q.name, detail: `${THEMES[plan.theme].label} · ${calls[0]?.label ?? ''}`, tone: 'region' });
      } else if (plan.kind === 'town') {
        if (arm) this.visitArmory(arm.tier);
        this.events.emit('town_visited', { id: q.id, name: q.name, regionId: q.region, port: plan.theme === 'port' });
        // Todd 2026-12-13: the arrival used to be a toast ("Cinderford / Town · Sunpetal Downs") on
        // top of the action bar that already names the town. Now the bar says it: its second line
        // shows where this is for the first few seconds, and no toast covers the bar or Leave.
        this.inside.note = { text: `${THEMES[plan.theme].label} · ${this.planet.regions[q.region]?.name ?? ''}`, t: ARRIVAL_NOTE_S };
        track('town_visit', { port: plan.theme === 'port', first, region: q.region });
      } else if (plan.kind === 'castle') {
        this.events.emit('castle_visited', { id: q.id, name: q.name, regionId: q.region, ruler: `${castle!.title} ${castle!.ruler}`, first });
        this.inside.note = { text: `${castle!.title} ${castle!.ruler}'s court`, t: ARRIVAL_NOTE_S };   // in the bar, as for towns
        for (const n of this.inside.map.npcs.filter(n => n.role === 'guard').slice(0, 2)) this.events.emit('npc_met', { castleId: q.id, role: 'guard', name: n.name });
        track('castle_visit', { first, region: q.region });
      } else {
        this.events.emit('dungeon_entered', { id: q.id, name: q.name, regionId: q.region, theme: plan.theme, floors: plan.floors, floor: this.inside.floor });
        track('dungeon_enter', { theme: plan.theme, floors: plan.floors, floor: this.inside.floor });
        this.signals.toast({ title: `Entering ${q.name}`, detail: `${THEMES[plan.theme].label} · ${plan.floors} ${forge ? 'halls' : 'floors'} · Lv ${displayLevel(this.interiorLevel())}`, tone: 'boss' });
      }
    }
    this.namedPlace = '';
    this.signals.sound('region');
    this.signals.save();
    return true;
  }

  private loadFloor(n: number) {
    const s = this.inside!, g = this.game;
    s.floor = n;
    const castle = s.plan.kind === 'castle';
    if (s.plan.kind === 'town') {
      const pal = this.planet.regions[s.plan.region]?.palette ?? this.palette;
      const ground = paletteBlend(g.seed, s.poi.p);
      s.skin = townSkin(g.seed, placeById(g.seed, s.plan.id) ?? s.plan, pal, ground);
      s.glow = blendOf(ground, i => lightOf(i).tint).map(Math.round);
    }
    if (s.plan.kind === 'town' || castle) resetLayout(this.progress(), LAYOUT_REV[s.plan.kind as 'town' | 'castle']);
    s.map = generateFloor(s.plan, n, DAY(), { unlocked: this.townUnlocked(), ...(castle ? { secrets: this.townRec().cx ?? 0 } : {}) });
    const qv = s.quest;
    if (qv && !qv.done && (qv.floor < 0 || qv.floor === n)) {
      const cast = questCast(s.map, s.plan, qv.calls, { hurt: (g.hp ?? 1) < 0.7 });
      s.map = cast.floor;
      Object.assign(qv, { floor: n, contact: cast.contact, local: cast.local, extra: cast.extra, extraRole: cast.extraRole, order: cast.order, talked: [] });
    }
    s.art = renderFloor(s.map, s.plan.theme, hash(g.seed, hashId(s.plan.id), n), s.plan.kind === 'dungeon', s.skin);
    s.roofs = s.map.buildings && s.map.tier ? renderRoofs(s.map, hash(g.seed, hashId(s.plan.id), 5), s.skin) : null;
    s.towers = s.map.tier ? renderTowers(s.map, s.skin) : undefined;
    s.camX = s.map.start.x; s.camY = s.map.start.y; s.note = null;
    followSnap(s.follow, s.camX, s.camY);
    const st = s.map.start;
    s.x = st.x; s.y = st.y; s.cell = { ...st };
    s.route = []; s.goal = null;
    s.squad = s.plan.kind === 'dungeon' ? new Squad(s.map, st, hash(g.seed, hashId(s.plan.id), n * 13 + 1), hash(g.seed, hashId(s.plan.id), n)) : null;
    s.stepIn = (this.inForge ? FORGE_STEPS : 14) + hash(g.seed, hashId(s.plan.id), n * 7) % 9;
    s.atBoss = false; s.bossWait = 0; s.stop = 0; s.wait = 0; s.offer = null; s.bubble = null;
    // Towns and castles: the party splits up (design §2.11), seeded per visit (the minute it started).
    s.regroup = null;
    // Todd 2026-12-11 (town fun): a visit is 30-90 s of idle play, a little longer while corners are left to find.
    s.visitMax = clamp(40 + 4 * this.unexplored().length, 45, 62);
    // (In a town the companions are not called to the gate meanwhile: the town itself comes after the quest.)
    if (qv && !qv.done) s.visitMax = s.plan.kind === 'town' ? QUEST_VISIT_MAX + 15 : Math.min(s.visitMax, QUEST_VISIT_MAX + 15);
    // Big castles: the party keeps together and explores room by room (castle-gen.ts castleTour).
    s.mates = s.plan.kind === 'dungeon' || s.plan.kind === 'site' || castle ? null : planVisit(s.map, s.plan.kind, hash(g.seed, hashId(s.plan.id), Math.floor(Date.now() / 60_000)),
      g.heroes.map(h => archeOf(JOBS[h.job] ?? JOBS[0])), 0, i => this.isExplored(i));
    s.trail = s.squad || s.mates ? null : new InteriorTrail(st);
    s.life = null; this.pokedSecret = false; this.calledHome = 0;
    if (s.plan.kind === 'town' || castle) this.setupLife(s);
    if (castle) {
      // This visit's tour: the ruler (the quest's contact) and the treasury, then rooms not yet explored,
      // nearest first; whatever the time budget leaves waits for the next visit.
      this.keepStart(s, qv && !qv.done ? 20 : 0);
    }
    const prog = this.progress();
    prog.f = Math.max(prog.f, n);
    g.world!.inside!.floor = n;
  }

  /** Leave with the iris-out transition (progress is kept); an optional notice after arriving outside. */
  private leaveInterior(why?: Notice, force = false) {
    const s = this.inside;
    if (!s || s.fade?.kind === 'out') return;
    // Leaving (or skipping) a quest visit never loses the step: it completes on the way out.
    if (s.quest && !s.quest.done) this.questReached(true);
    if (s.mates?.length && !force) {
      // Everyone walks back to the gate first and leaves together (a second Leave tap skips the wait).
      if (!s.regroup) {
        s.regroup = { why, t: 0 };
        regroup(s.map, s.mates);
        s.goal = { kind: 'exit', at: s.map.up }; s.route = this.routeTo(s.goal);
        s.wait = 0; s.offer = null; s.talkTo = null; s.atBoss = false;
        return;
      }
      if (!allHome(s.mates) && s.regroup.t < 14) return;
      why = why ?? s.regroup.why;
    }
    s.fade = { kind: 'out', t: 0, why };
    s.offer = null; s.atBoss = false;
  }

  /** Back on the overworld, a couple of tiles past the entrance, facing on. */
  private exitInterior(away = false) {
    const s = this.inside!, w = this.game.world!;
    this.inside = null;
    w.inside = undefined;
    if (s.hall) { this.exitHall(s, away); return; }
    this.explorer.mark(s.poi.id, Date.now());
    const out = walk(s.entry.p, s.entry.f, 2.5);
    this.jump(this.chart.blocked(out.p) ? s.entry.p : out.p, s.entry.f);
    if (s.unclaimed && away && s.fade?.kind !== 'out') this.claimAgain(s.poi.id);
    // A long stay cut short by the app going away: back in for the rest of it, if the party is still at the gate.
    if (s.stay && away && s.fade?.kind !== 'out' && !s.regroup) this.arrivedAt = { id: s.poi.id, until: this.clock + DEST_GRACE };
    this.nextEnemy = this.clock + LULL_ARRIVE;
    this.manualUntil = 0;
    this.signals.save();
  }

  /** Back out of a landmark, at its door: claimed, its arrival moment plays now (the look round it from outside). */
  private exitHall(s: Inside, away: boolean) {
    const g = this.game, w = g.world!, q = s.poi, hall = s.hall!;
    this.jump(s.entry.p, s.entry.f);
    if (this.hold) { this.pole = this.hold.pole; w.pole = this.pole; }
    this.nextEnemy = this.clock + LULL_ARRIVE;
    this.manualUntil = 0;
    if (hall.done) {
      // Claimed is the journal's to keep: no progress record (they are capped, and dungeons need theirs).
      if (w.interiors) delete w.interiors[q.id];
      if (!away) this.tellHall();   // (away: told on return, hallAgain)
    } else if (away && s.fade?.kind !== 'out') w.hall = { id: q.id, kind: q.kind, name: q.name, region: q.region, p: q.p };
    else this.explorer.mark(q.id, Date.now());   // left early (Leave): not claimed, and not gone straight back into (hallLeft)
    this.signals.save();
  }

  /**
   * Towns, castles and dungeons. The camera follows AFTER the party has moved this frame (no one-frame
   * lag), with a dead zone and a critically damped spring (camfollow.ts) on the party's centre: towns
   * and castles the leader, dungeons the middle of the squad.
   */
  private updateInside(dt: number) {
    const s = this.inside!;
    this.updateInsideParty(dt);
    if (this.inside !== s) return;   // left (or changed floor and the follow was snapped)
    const fx = s.squad ? s.squad.w.reduce((a, h) => a + h.x, 0) / 4 : s.x, fy = s.squad ? s.squad.w.reduce((a, h) => a + h.y, 0) / 4 : s.y;
    followStep(s.follow, fx, fy, dt);
    s.camX = s.follow.x; s.camY = s.follow.y;
  }

  private updateInsideParty(dt: number) {
    const s = this.inside!;
    // A save from before 2026-12-13 inside a dungeon still walking to it: that walk is done.
    const wd = this.game.world!.dest;
    if (wd?.id === s.plan.id) this.advanceDest(wd);
    this.ageFloats(dt);
    this.emitPlace();
    s.time += dt;
    if (s.bubble && (s.bubble.t -= dt) <= 0) s.bubble = null;
    // A quest visit never drags on: past the budget the step completes and the party heads out.
    if (s.quest && !s.quest.done && s.time > QUEST_VISIT_MAX && !this.battle && !s.fade) this.questReached();
    if (s.fade) {
      const fd = s.fade;
      fd.t += dt;
      if (fd.kind === 'in' && fd.t >= IN_FADE) s.fade = null;
      else if (fd.kind === 'stairs') {
        if (!fd.done) {
          fd.done = true;
          this.snapshot();
          this.loadFloor(s.floor + 1);
          this.events.emit('dungeon_floor', { id: s.plan.id, floor: s.floor, floors: s.plan.floors });
          this.signals.save();
        }
        if (fd.t >= STAIRS) s.fade = null;
      } else if (fd.kind === 'out') {
        this.snapshot();
        this.exitInterior();
        if (fd.why) this.signals.toast(fd.why);
        return;
      }
      if (s.fade) return;
    }
    if (s.mates) {
      for (const e of stepMates(s.map, s.mates, dt)) this.mateFind(e);
      if (s.regroup) s.regroup.t += dt;
    }
    if (s.note && (s.note.t -= dt) <= 0) s.note = null;
    if (s.map.spots?.length) this.exploreTick();
    if (s.life && !this.battle) this.lifeTick(s, dt);
    // Failsafe (town fun): no town or castle visit outlasts its budget by more than 45 s, whatever happens inside.
    if ((s.plan.kind === 'town' || s.plan.kind === 'castle') && s.time > s.visitMax + 45 && !this.battle && this.shopHold <= 0) { this.claimInside(); this.leaveInterior(undefined, true); return; }
    // A landmark: past its time the aim counts as reached and the party heads out, so nothing in there can keep it.
    if (s.hall && s.time > HALL_MAX + (s.quest ? QUEST_VISIT_MAX : 0) && !this.battle) { this.claimHall(s); this.leaveInterior(undefined, true); return; }
    if (this.battle) { this.fight(dt); return; }
    this.recover(dt);
    this.moving = false;
    if (this.resting || this.opening) return;   // a treasure reveal holds the party
    if (s.wait > 0) {
      // t381u: the party waits at the counter while the armory shop is open.
      // Shopping is not taken from the visit: the library and the rest are still to come.
      if (this.shopHold > 0) { this.shopHold -= dt; s.visitMax += dt; return; }
      s.wait -= dt;
      if (s.wait <= 0) { s.offer = null; s.goal = null; if (s.advance) s.stop++; }
      return;
    }
    s.reading = false;   // also when a tap or Leave cut the reading short
    if (s.atBoss) {
      s.bossWait += dt;
      // Idle-friendly (Todd 2026-12-13): no tap within BOSS_AUTO seconds, the party faces the boss itself.
      if (!s.bossLost && s.bossWait >= BOSS_AUTO && !this.battle) {
        this.decide('fight', `${this.bossName()}: no tap in ${BOSS_AUTO} s, the party faces it`);
        this.faceBoss();
        return;
      }
      if (s.bossWait >= BOSS_WAIT) this.leaveInterior({ title: 'The party climbs back out', detail: `${this.bossName()} still waits below. Come back and tap to face it; progress is kept.`, tone: 'boss' });
      return;
    }
    if (!s.goal) {
      s.goal = this.nextGoal();
      if (!s.goal) { this.claimInside(); this.leaveInterior(); return; }
      s.goalT = 0;
      if (s.squad) { s.route = []; s.squad.setGoal(s.map, s.goal.at, s.goal.kind === 'chest' || s.goal.kind === 'boss' || s.goal.kind === 'stop' || s.goal.kind === 'sight' ? 1 : 0); }
      else s.route = this.routeTo(s.goal);
    }
    if (s.squad) { this.stepSquad(s, s.squad, s.goal, dt); return; }
    let step = IN_SPEED * dt;
    while (step > 0 && s.route.length) {
      const n = s.route[0];
      const dx = n.x - s.x, dy = n.y - s.y, d = Math.hypot(dx, dy);
      if (d <= step) {
        s.x = n.x; s.y = n.y; step -= d;
        s.trail?.walk(s.x, s.y, d);
        s.route.shift();
        this.enterCell(n);
        if (this.battle || s.fade) return;
      } else {
        s.x += dx / d * step; s.y += dy / d * step;
        s.trail?.walk(s.x, s.y, step);
        step = 0;
      }
      this.moving = true;
    }
    if (!s.route.length) this.arrive(s.goal);
  }

  private enterCell(c: Cell) {
    const s = this.inside!;
    s.cell = c;
    this.game.distance += 1;
    const left = s.squad ? s.squad.distOf(s.map, s.squad.lead(s.map)) : s.route.length;
    if (s.plan.kind !== 'dungeon' || s.goal?.kind === 'boss' && left < 3) return;
    if (--s.stepIn <= 0) {
      s.stepIn = (this.inForge ? FORGE_STEPS : 14) + hash(this.game.seed, this.spawnCount, 17) % 9;
      this.interiorFight('fight');
    }
  }

  /**
   * Dungeons: everyone walks their own way to the goal (squad.ts). The hero nearest the goal leads (the
   * encounter count runs off their steps); whoever gets there first acts on it (opens the chest).
   */
  private stepSquad(s: Inside, sq: Squad, goal: Goal, dt: number) {
    const hit = sq.step(s.map, dt, IN_SPEED * 0.8);
    s.goalT += dt;
    const L = sq.w[sq.lead(s.map)];
    s.x = L.x; s.y = L.y;
    this.moving = sq.w.some(h => h.moving);
    const c = { x: Math.round(L.x), y: Math.round(L.y) };
    if (c.x !== s.cell.x || c.y !== s.cell.y) {
      this.enterCell(c);
      if (this.battle || s.fade) return;
    }
    if (hit >= 0) {
      const h = sq.w[hit];
      s.x = h.x; s.y = h.y; s.cell = { x: Math.round(h.x), y: Math.round(h.y) };
      this.arrive(goal);
    } else if (s.goalT > (this.inForge ? 150 : 40)) {
      // Failsafe: a squad wedged somewhere regroups at the goal.
      sq.reset(s.map, goal.at);
      s.goal = null;
    }
  }

  private nextGoal(): Goal | null {
    const s = this.inside!, m = s.map;
    if (s.talkTo !== null) {
      const i = s.talkTo;
      s.talkTo = null;
      if (m.npcs[i]) return { kind: 'stop', at: m.npcs[i].at, index: -1 - i };
    }
    // A quest visit: past the local (and the healer or merchant) to the contact, then out again.
    const qv = s.quest;
    if (qv && !s.regroup) {
      if (!qv.done && qv.contact < 0) this.questReached();
      if (!qv.done) {
        const i = qv.order.find(k => !qv.talked.includes(k)) ?? qv.contact;
        return { kind: 'stop', at: m.npcs[i].at, index: -1 - i };
      }
      // A town: on to its walk (planTour, the armory first in an armory town).
      // A castle: the report is in; now the keep is the party's to explore (its tour carries on).
      // (A landmark not claimed yet: on to its aim.)
      if (s.plan.kind !== 'dungeon' && s.plan.kind !== 'castle' && s.plan.kind !== 'town' && (!s.hall || s.hall.done)) return { kind: 'exit', at: m.up };
      if (qv.only) return null;
    }
    if (s.hall) {
      // Round the rooms not looked into yet, to the aim, and out.
      const seen = this.progress().hr ?? 0;
      while (!s.hall.done && m.stops[s.stop]?.kind === 'look' && seen & (1 << m.stops[s.stop].room!)) s.stop++;
      const st = s.hall.done ? undefined : m.stops[s.stop];
      // (Out of stops and still not claimed, which the aims never leave it: it is claimed on the way out.)
      if (!st || st.kind === 'exit') { this.claimHall(s); return { kind: 'exit', at: m.up }; }
      return { kind: 'stop', at: st.at, index: s.stop };
    }
    if (s.plan.kind !== 'dungeon') {
      if (s.reads?.length && s.time < s.visitMax) return { kind: 'shelf', at: s.reads[0] };
      let st: Stop | undefined = m.stops[s.stop];
      // An idle town visit wraps up after about a minute and a half (unless the player chose Stay).
      if ((s.plan.kind === 'town' || s.plan.kind === 'castle') && s.time > s.visitMax) st = m.stops[s.stop = m.stops.length - 1];
      // Towns are big now: a stop the leader could not see and be back at the gate from in time waits for another day.
      if (m.tier && st && st.kind !== 'exit' && s.time > 20 && s.time < s.visitMax
        && s.time + (Math.abs(st.at.x - s.cell.x) + Math.abs(st.at.y - s.cell.y) + Math.abs(st.at.x - m.up.x) + Math.abs(st.at.y - m.up.y)) * 1.25 / IN_SPEED + 4 > s.visitMax + 8) st = m.stops[s.stop = m.stops.length - 1];
      // No new show (5-15 s) when the visit's time is nearly up.
      while (st?.kind === 'activity' && s.time + 16 > s.visitMax) st = m.stops[++s.stop];
      // Castles: no crypt fight or tower climb starts in the last few seconds.
      while ((st?.kind === 'crypt' || st?.kind === 'tower') && s.time + 9 > s.visitMax) st = m.stops[++s.stop];
      // Towns are big now: when the leader turns for the gate, so does everyone not yet on the way (lifeTick calls
      // the far ones earlier).
      if (m.tier && s.mates?.length && st?.kind === 'exit') s.mates.forEach((_, j) => { if (!(this.calledHome & (1 << j))) { this.calledHome |= 1 << j; callHome(m, s.mates!, j); } });
      // Before heading out, the leader looks into corners nobody has found yet (while the visit lasts).
      // (On a long stay that is before bed: the inn is its last stop.)
      const bed = !!s.stay && !s.stay.night && st?.kind === 'inn' && s.stop === m.stops.length - 2;
      if ((st?.kind === 'exit' && !s.stay?.night || bed) && s.time < s.visitMax) {
        const claimed = new Set((s.mates ?? []).flatMap(mt => mt.acts.slice(mt.k).map(a => a.spot)));
        let best: Goal | null = null, bd = Infinity;
        // (Not in a keep: its tour brings the party to every room in turn, each with its own welcome.)
        for (const i of s.life?.keep ? [] : this.unexplored()) {
          if (claimed.has(i)) continue;
          const at = m.spots![i].at, d = Math.abs(at.x - s.cell.x) + Math.abs(at.y - s.cell.y);
          // Towns are big now: only a corner the leader can reach and be back at the gate from in time.
          if (m.tier && (d + Math.abs(at.x - m.up.x) + Math.abs(at.y - m.up.y)) * 1.3 > (s.visitMax - s.time) * IN_SPEED) continue;
          if (d < bd) { bd = d; best = { kind: 'spot', at, index: i }; }
        }
        if (best) return best;
        // Then a secret stash nobody has turned up yet (town-life.ts): the leader pokes about near it.
        const rec = this.townRec();
        const inReach = (at: Cell) => !m.tier || (Math.abs(at.x - s.cell.x) + Math.abs(at.y - s.cell.y) + Math.abs(at.x - m.up.x) + Math.abs(at.y - m.up.y)) * 1.3 <= (s.visitMax - s.time) * IN_SPEED;
        const sec = s.life?.secrets.findIndex((c, k) => !((rec.s ?? 0) & (1 << k)) && inReach(c)) ?? -1;
        if (sec >= 0 && s.time < s.visitMax - 10 && !this.pokedSecret) { this.pokedSecret = true; return { kind: 'spot', at: s.life!.secrets[sec] }; }
      }
      if (bed) { s.stay!.night = true; if (s.mates) gatherAt(m, s.mates, st!.at); }
      return st ? { kind: st.kind === 'exit' ? 'exit' : 'stop', at: st.at, index: s.stop } : { kind: 'exit', at: m.up };
    }
    const prog = this.progress(), bits = prog.c[s.floor] ?? 0;
    let best: Goal | null = null, bd = Infinity;
    m.chests.forEach((c, i) => {
      if (bits & (1 << i)) return;
      const d = pathTo(m, s.cell, c).length;
      if (d && d < bd) { bd = d; best = { kind: 'chest', at: c, index: i }; }
    });
    m.sights?.forEach((o, i) => {
      if ((prog.lk?.[s.floor] ?? 0) & 1 << i) return;
      const d = pathTo(m, s.cell, o.at).length;
      if (d && d < bd) { bd = d; best = { kind: 'sight', at: o.at, index: i }; }
    });
    if (best) return best;
    if (m.miniBoss && !this.captainDown()) return { kind: 'mini', at: m.miniBoss };
    if (m.down) return { kind: 'down', at: m.down };
    if (m.boss && !this.bossDown()) return { kind: 'boss', at: m.boss };
    if (m.portal) return { kind: 'portal', at: m.portal };
    return null;
  }

  /** One detour toward a secret stash per visit. */
  private pokedSecret = false;
  /** Towns: which companions have been called to the gate (a bit each, once per visit). */
  private calledHome = 0;

  private routeTo(goal: Goal): Cell[] {
    const s = this.inside!, m = s.map;
    const target = goal.kind === 'exit' ? m.up : goal.at;
    if (target.x === s.cell.x && target.y === s.cell.y) return [];
    const path = pathTo(m, s.cell, target);
    // Stop beside chests (solid) and in front of the boss.
    if (goal.kind === 'chest' || goal.kind === 'boss' || (goal.kind === 'stop' && !passable(m, target.x, target.y))) path.pop();
    return path;
  }

  private arrive(goal: Goal) {
    const s = this.inside!, g = this.game;
    switch (goal.kind) {
      case 'chest': {
        const prog = this.progress();
        prog.c[s.floor] = (prog.c[s.floor] ?? 0) | 1 << goal.index!;
        s.goal = null;
        this.interiorChest();
        this.claimInside();
        break;
      }
      case 'sight': {
        const prog = this.progress(), lk = prog.lk ??= [], o = s.map.sights![goal.index!];
        while (lk.length <= s.floor) lk.push(0);
        lk[s.floor] |= 1 << goal.index!;
        s.goal = null; s.wait = SIGHT_SECS; s.advance = false;
        s.bubble = { at: o.at, lines: wrap(prog.b && o.after || o.text, 27, 6), t: SIGHT_SECS };
        this.claimInside();
        break;
      }
      case 'mini': s.goal = null; this.interiorFight('mini'); break;
      case 'down': this.claimInside(); s.goal = null; s.fade = { kind: 'stairs', t: 0 }; this.signals.sound('land'); break;
      case 'boss':
        s.goal = null;
        this.claimInside();   // every floor explored, to the boss's door (it may be too strong for now)
        if (this.bossTooStrong()) return;
        s.atBoss = true; s.bossWait = 0;
        if (!s.bossSeen) {
          s.bossSeen = true;
          this.signals.toast({ title: `${this.bossName()} waits beyond the door`, detail: `Tap to face it now, or the party goes in on its own in ${BOSS_AUTO} seconds.`, tone: 'boss' });
        }
        break;
      case 'portal': this.claimInside(); this.leaveInterior(); break;
      case 'exit': if (!s.regroup) this.claimInside(); if (!this.keepFarewell()) this.leaveInterior(); break;
      case 'shelf': s.goal = null; s.reads?.shift(); this.readBook(goal.at); break;
      case 'spot': s.goal = null; s.wait = 1.4; s.advance = false; break;
      case 'stop': {
        const i = goal.index!;
        s.advance = i >= 0;
        this.castleStop(i >= 0 ? s.map.stops[i] : { at: goal.at, kind: 'talk', npc: -1 - i });
        if (i >= 0 && ['ruler', 'treasury', 'crate'].includes(s.map.stops[i].kind)) this.claimInside();
        break;
      }
    }
    void g;
  }

  private castleStop(stop: Stop) {
    const s = this.inside!, g = this.game, c = s.plan.castle;
    const talk = (role: NpcRole, fallback: string, who?: { name: string; at: Cell }) => {
      const n = who ?? s.map.npcs.find(x => x.role === role) ?? { name: role === 'board' ? 'the quest board' : role, at: stop.at };
      this.events.emit('npc_met', { castleId: s.plan.id, role, name: n.name });
      track('npc_talk', { role, kind: s.plan.kind });
      let line = fallback;
      try {
        const r = this.interiorHooks.talk?.(role, { id: s.plan.id, kind: s.plan.kind === 'town' ? 'town' : 'castle', name: s.plan.name, regionId: s.plan.region, ruler: c ? `${c.title} ${c.ruler}` : '', npc: n.name });
        if (r) { line = r.line; r.action?.(); }
      } catch (err) { console.error('interior hook failed', err); }
      return { n, line };
    };
    const say = (at: Cell, line: string, t = 3.2) => {
      if (!line) return;
      s.bubble = { at, lines: wrap(line, 27, 5), t };
      const who = s.map.npcs.find(x => x.at === at || (x.at.x === at.x && x.at.y === at.y));
      if (who) this.heard(who.name, who.role, [line]);   // [talk-zoom] the talk log (not the quest board)
    };
    if (s.hall && (stop.kind === 'look' || stop.kind === 'aim' || stop.npc === 0 && s.plan.hall!.aim === 'talk')) { this.hallStop(s, stop); return; }
    const day = DAY(), town = hashId(s.plan.id);
    // Towns (town-venues.ts): a venue, a feature, a tradesperson or a story's next step plays its own scene.
    if (s.plan.kind === 'town' && this.townScene(stop)) return;
    // Castle life (castle-life.ts): a room's remark, a feature's event, a mystery's step.
    if (s.life?.keep && this.keepStop(stop)) return;
    switch (stop.kind) {
      case 'venue': case 'feature': s.wait = 0.4; break;
      case 'ruler': {
        const rh = hash(g.seed, hashId(s.plan.id), Math.floor(Date.now() / 86_400_000));
        const fb = s.map.keep ? rulerLine(s.map.keep.personality, rh, s.map.keep.style) : RULER_LINES[rh % RULER_LINES.length];
        const { n, line } = talk('ruler', fb);
        // A quest module may have its own word for the ruler (a quest hook line): it wins.
        if (line !== fb) {
          this.signals.toast({ title: n.name, detail: line, tone: 'region' });
          s.wait = 2.5;
        } else this.audience(n, line);
        break;
      }
      case 'activity': this.activityStart(stop.act ?? 0); break;
      case 'rare': this.rareOffer(); break;
      case 'treasury': this.royalChest(); break;
      case 'banquet': {
        // A seat at the banquet: everyone eats (HP full), and a guest has something to say.
        const guests = s.map.npcs.filter(x => x.act === 'feast');
        const who = guests[hash(g.seed, town, day + Math.floor(s.time)) % Math.max(1, guests.length)];
        if ((g.hp ?? 1) < 1) this.heroFloats.push({ text: 'HP full', color: '#9ff0c8', age: 0, x: 0, y: 0 });
        restoreParty(g, { revive: false }); this.jobs.load(g); this.resting = false;
        this.signals.sound('heal');
        const kv = s.life?.keep;
        const line = kv ? banquetLine(kv.ctx, kv.tally, hash(g.seed, town, day * 13 + kv.n)) : chatterLine({ ...(s.life?.ctx ?? this.chatCtx(s)), castle: true }, hash(g.seed, town, day * 13 + Math.floor(s.time)));
        say(who?.at ?? stop.at, `${who ? `${who.name[0].toUpperCase()}${who.name.slice(1)}: ` : ''}${line}`, 3.2);
        s.wait = 3.2;
        break;
      }
      case 'spar': {
        // Watching the knights in the ring; the fighter is invited in for a bout now and then.
        const knights = s.map.npcs.filter(x => x.act === 'spar');
        const k0 = knights[0], k1 = knights[1];
        const lines = k0 && k1 ? [`${k0.name} and ${k1.name} trade blows. Clang! Clang! The squires cheer.`, `“Again!” bellows ${k0.name}. ${k1.name} sighs and raises a shield.`, `${heroNames[0] ?? 'Our hero'} steps in for a bout. ${k1.name} yields with a grin!`] : ['The yard rings with practice blows.'];
        say(k0?.at ?? stop.at, lines[hash(g.seed, town, day + Math.floor(s.time / 7)) % lines.length], 4);
        this.signals.sound('clang');
        s.wait = 4.5;
        break;
      }
      case 'smith': case 'merchant': {
        // t381u: tiers are bought only at the armories (bigworld/armories.ts), in their towns.
        const { n, line } = talk(stop.kind, '');
        if (stop.kind === 'smith' && s.plan.armory) { this.armoryCounter(s.plan.armory, n); break; }
        const next = this.nextArmory();
        const hint = stop.kind === 'smith' && next ? `Our forge only mends. For Tier ${next.tier} steel, the armory at ${next.place.name} is the place.` : line;
        if (hint) say(n.at, hint, 3);
        s.wait = hint ? 3 : 0.8;
        break;
      }
      case 'chapel': {
        // The church (2026-12-11): raises the fallen for a fee (vitals.ts churchFee), heals everyone.
        if (koCount(g)) this.townCare(s.plan.name);
        else {
          if ((g.hp ?? 1) < 1) this.heroFloats.push({ text: 'HP full', color: '#9ff0c8', age: 0, x: 0, y: 0 });
          restoreParty(g, { revive: false }); this.jobs.load(g);
        }
        this.resting = false;
        this.signals.sound('xp');
        s.wait = 1.5;
        break;
      }
      case 'sage': {
        const { n, line } = talk('sage', '');
        if (line) this.signals.toast({ title: n.name, detail: line, tone: 'region' });
        s.wait = line ? 2.5 : 0.8;
        // Then along the shelves: a few books, and word of places to go. The visit runs on for them.
        s.reads = this.libraryReads(stop);
        s.visitMax += s.reads.length * (READ_SECS + 1.5);
        break;
      }
      case 'talk': {
        const npc = s.map.npcs[stop.npc!];
        if (!npc) { s.wait = 0.1; break; }
        if (s.quest && this.questTalk(stop.npc!)) break;
        // Town life: about half the time the villager talks to (and about) the party itself.
        const hc = hash(g.seed, town + stop.npc! * 131, day * 977 + Math.floor(s.time / 20));
        const base = this.keepTalk(npc, hc) ?? (npc.say && c ? castleLine(npc.say, s.plan.name, c.title, hc)
          : hc % 100 < 50 ? chatterLine(s.life?.ctx ?? this.chatCtx(s), hc) : villagerLine(g.seed, town, stop.npc!, day, this.talkContext()));
        const { line } = talk(npc.role, base, npc);
        say(npc.at, this.hear(line, this.talkContext().places));
        s.wait = 3.2;
        break;
      }
      case 'inn': {
        const { n, line } = talk('innkeeper', placeLine('inn', g.seed, town, day));
        if ((g.hp ?? 1) < 1) this.heroFloats.push({ text: 'HP full', color: '#9ff0c8', age: 0, x: 0, y: 0 });
        restoreParty(g, { revive: false }); this.jobs.load(g); this.resting = false;   // the inn heals the living (and MP)
        // Town life: a short rest leaves the party well rested (fights pay a little more XP for a while)...
        const w = g.world!, now = Date.now(), fresh = !(w.rested && w.rested > now), night = !!s.stay?.night, innName = s.map.buildings?.find(b => b.kind === 'inn')?.name ?? 'the inn';
        w.rested = Math.max(w.rested ?? 0, now + (night ? NIGHT_REST_MINUTES : REST_MINUTES) * 60_000);
        if (night) {
          // The end of a long stay: a proper sleep, everyone together.
          this.signals.sound('heal');
          this.signals.toast({ title: 'A good night’s rest', detail: `The party has seen ${s.plan.name} and sleeps at ${innName}. Fights pay ${Math.round(REST_BONUS * 100)}% more XP for ${NIGHT_REST_MINUTES} min.`, tone: 'level' });
          s.note = { text: 'Resting at the inn', t: NIGHT_SECS };
          say(n.at, line, 4);
          for (let k = 0; k < 4; k++) this.heroFloats.push({ text: 'Zzz', color: '#c8e0ff', age: -2 - k * 2.5, x: 0, y: 0 });
          s.wait = NIGHT_SECS;
          this.signals.save();
          break;
        }
        if (fresh) this.signals.toast({ title: 'Well rested', detail: `A short rest at ${innName}: fights pay ${Math.round(REST_BONUS * 100)}% more XP for ${REST_MINUTES} min.`, tone: 'level' });
        // ...and the tavern has word of somewhere new, once a day.
        const rec = this.townRec();
        const [q] = rec.tv === day ? [] : this.revealRumours(s.poi.p, 1, n.name);
        if (q) {
          rec.tv = day;
          say(n.at, `Psst. A traveller left this in the common room: ${this.rumourText(q, s.poi.p)}`, 3.6);
          s.note = { text: `${q.name} added to the Map`, t: 4 };
          this.signals.sound('region');
          s.wait = 3.6;
        } else {
          say(n.at, repTier(rec.rep) >= 2 ? `Your usual table's free! ${line}` : line, 2.6);
          this.signals.sound('xp');
          s.wait = 2.6;
        }
        this.signals.save();
        break;
      }
      case 'shop': {
        const { n, line } = talk('shopkeeper', placeLine('shop', g.seed, town, day));
        say(n.at, line, 3);
        s.wait = 3;
        break;
      }
      case 'church': {
        const { n, line } = talk('priest', placeLine('church', g.seed, town, day));
        say(n.at, line, 2.4);
        s.wait = 2.4;
        break;
      }
      case 'board': {
        const { line } = talk('board', placeLine('board', g.seed, town, day));
        say(stop.at, line, 3);
        s.wait = 3;
        break;
      }
      case 'hidden': {
        const prog = this.progress();
        s.wait = 0.6;
        if (prog.h === day) break;
        prog.h = day;
        this.signals.sound('chest');
        const lvl = encounterLevel(this.placeLevel, partyPower(g));
        if (hash(g.seed, town, day) % 4 === 0) this.dropLoot(Math.max(1, lootTier(lvl, hash(g.seed, town, day + 1))), `Hidden in ${s.plan.name}`, null, undefined, true);
        else {
          const gold = liveGold(g, chestGold(g, 0.5));
          earnGold(g, gold, 'castle');
          this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0, x: 0, y: 0 });
          this.signals.toast({ title: 'Something shiny!', detail: `Found ${format(gold)} gold tucked away in ${s.plan.name}.` });
        }
        this.signals.save();
        break;
      }
      case 'area': s.wait = 0.5; break;
      case 'crate': this.castleCrate(stop.chest ?? -1); break;
      case 'secret': this.castleSecret(stop.secret ?? -1); break;
      case 'tower': this.towerTop(stop); break;
      case 'crypt': this.cryptStart(); break;
      case 'exit': this.leaveInterior(); break;
    }
  }

  // ---- big castles (castle-gen.ts) ------------------------------------------------------------

  /** A castle chest: opens once, ever (gold, or now and then a piece of gear). */
  private castleCrate(i: number) {
    const s = this.inside!, g = this.game, prog = this.progress();
    if (i < 0 || i >= s.map.chests.length || chestTaken(prog, i) || Math.hypot(s.x - s.map.chests[i].x, s.y - s.map.chests[i].y) > 2.6) { s.wait = 0.1; return; }   // (too far: behind a wall still shut)
    takeChest(prog, i);
    g.chests++;
    this.signals.sound('chest');
    const hidden = s.map.rooms?.some(r => r.hidden && s.map.chests[i].x >= r.x && s.map.chests[i].x < r.x + r.w && s.map.chests[i].y >= r.y && s.map.chests[i].y < r.y + r.h);
    const lvl = encounterLevel(this.placeLevel, partyPower(g));
    if (hidden || hash(g.seed, hashId(s.plan.id), 31 + i) % 3 === 0) this.dropLoot(Math.max(1, lootTier(lvl, hash(g.seed, hashId(s.plan.id), 41 + i))), `${hidden ? 'A hidden chest' : 'A chest'} in ${s.plan.name}`, null, undefined, true);
    else {
      const gold = liveGold(g, chestGold(g, CASTLE_CHEST_GOLD));
      earnGold(g, gold, 'castle');
      this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0, x: 0, y: 0 });
      s.note = { text: `A chest: ${format(gold)} gold`, t: 2.5 };
    }
    s.wait = 1.4;
    this.signals.save();
  }

  /** A secret door: the leader taps the stones, and the wall swings open. Found once, ever. */
  private castleSecret(k: number) {
    const s = this.inside!, g = this.game, keep = s.map.keep, rec = this.townRec();
    const sec = keep?.secrets[k];
    if (!sec || (rec.cx ?? 0) & (1 << k)) { s.wait = 0.1; return; }
    rec.cx = (rec.cx ?? 0) | secretBits(s.map, k);   // (a passage: both its doors)
    openSecret(s.map, k);
    s.art = renderFloor(s.map, s.plan.theme, hash(g.seed, hashId(s.plan.id), s.floor), false);
    const who = heroNames[hash(g.seed, hashId(s.plan.id), k) % 4] ?? 'Someone';
    s.note = { text: `${who} found a secret door!`, t: 3.5 };
    s.bubble = { at: sec.front, lines: wrap(`A draught behind the stones… ${sec.name[0].toUpperCase()}${sec.name.slice(1)}!`, 27, 5), t: 2.6 };
    this.signals.sound('region');
    this.events.emit('npc_met', { castleId: s.plan.id, role: 'villager', name: sec.name });
    s.wait = 2.6;
    this.signals.save();
  }

  /** A tower climb: the view from the top, and (once per tower, ever) word of a place seen from up there. */
  private towerTop(stop: Stop) {
    const s = this.inside!, g = this.game, keep = s.map.keep, rec = this.townRec(), life = s.life;
    const k = keep?.towers.findIndex(t => t.at.x === stop.at.x && t.at.y === stop.at.y) ?? -1;
    const name = k >= 0 ? keep!.towers[k].name : 'the tower';
    if (life) life.view = { t: 0, dur: 4.2, name };
    s.wait = 4.4;
    this.signals.sound('chime');
    if (k >= 0 && k < 16 && !((rec.cv ?? 0) & (1 << k))) {
      rec.cv = (rec.cv ?? 0) | (1 << k);
      const [q] = this.revealRumours(s.poi.p, 1, `the top of ${name}`);
      if (q) {
        s.note = { text: `${q.name} added to the Map`, t: 4 };
        this.signals.toast({ title: `From ${name}: ${q.name}`, detail: `${this.rumourText(q, s.poi.p)} · added to the Map`, tone: 'region' });
        this.signals.save();
        return;
      }
    }
    s.note = { text: towerLine(name, hash(g.seed, hashId(s.plan.id), DAY() + k)), t: 4 };
  }

  /** The crypt: the dead stir and the party puts them back to rest (a short fight that plays itself). */
  private cryptStart() {
    const s = this.inside!, cr = s.map.keep?.crypt;
    if (!s.life || !cr) { s.wait = 0.1; return; }
    // Each rises in front of its coffin (the tile below it), not on it.
    this.keepFight(cr.coffins.length ? cr.coffins.map(c => ({ x: c.x, y: c.y + 1 })) : [cr.at], 0, 'The dead stir in the crypt!');
  }

  /** Something to fight inside the keep (the crypt's dead, an escaped beast, what a circle let in): `n` foes (0: two or three) at `cells`. */
  private keepFight(cells: Cell[], n: number, note: string, rest?: string) {
    const s = this.inside!, g = this.game, life = s.life;
    if (!life || !cells.length) { s.wait = 0.1; return; }
    const pal = familyOf(this.planet.regions[s.plan.region]?.palette ?? 0), info = REGIONS[pal];
    const fight = cryptFight(g.seed, s.plan.id, DAY() + Math.floor(s.time), partyLevel(g));
    const falls = n > 0 ? fight.falls.slice(0, n) : fight.falls, dur = n > 0 ? falls[falls.length - 1] + 1.2 : fight.dur;
    life.crypt = {
      t: 0, dur, paid: false, beat: 0, ...(rest ? { rest } : {}),
      foes: falls.map((fall, j) => {
        const roll = hash(g.seed, hashId(s.plan.id), 300 + j + DAY() + (rest ? 50 : 0));
        const m = memberOf(pal, roll, roll);
        const archetype = info.roster[roll % info.roster.length];
        return { at: cells[j % cells.length], look: m?.look ?? { archetype, hue: 270, size: 1, seed: roll }, fall, hit: -1 };
      }),
    };
    s.note = { text: note, t: 2 };
    this.signals.sound('frost');
    s.wait = dur + 0.4;
  }

  /** Per frame (lifeTick): the crypt fight's blows and its end; the tower view's clock. */
  private keepTick(s: Inside, dt: number) {
    const life = s.life!, g = this.game;
    if (life.view && (life.view.t += dt) >= life.view.dur) life.view = null;
    if (life.keep) stepFx(life.keep, dt);
    const cr = life.crypt;
    if (!cr) return;
    if (s.wait <= 0 && cr.t < cr.dur) { life.crypt = null; return; }   // walked away mid-fight: no prize
    cr.t += dt;
    const beat = Math.floor(cr.t / 0.45);
    if (beat > cr.beat && cr.t < cr.dur - 1) {
      cr.beat = beat;
      const alive = cr.foes.filter(f => f.fall > cr.t);
      if (alive.length) {
        const f = alive[beat % alive.length];
        f.hit = cr.t;
        this.signals.sound(beat % 3 ? 'hit' : 'clang');
      }
    }
    for (const f of cr.foes) if (f.fall <= cr.t && f.fall > cr.t - dt) this.signals.sound('thunk');
    if (cr.t >= cr.dur && !cr.paid) {
      cr.paid = true;
      const rec = this.townRec(), day = DAY();
      if (rec.cf === day || !takeDaily(g.world!, day)) { s.note = { text: cr.rest ?? 'The crypt is quiet again', t: 2.4 }; return; }
      rec.cf = day;
      const gold = liveGold(g, chestGold(g, CRYPT_GOLD)), xp = xpMinutesHere(g, CRYPT_XP_MIN);
      earnGold(g, gold, 'castle');
      this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0, x: 0, y: 0 });
      if (xp > 0) { earnXp(g, xp, 'castle'); this.rewardFloats.push({ text: xpFloatText(g, xp, format), color: '#9ff0c8', age: 0.15, x: 0, y: 9 }); }
      s.note = { text: `${cr.rest ?? 'The crypt is at rest'}. +${format(gold)} G${xp > 0 ? ` +${format(xp)} XP` : ''}`, t: 3 };
      this.signals.sound('victory');
      this.signals.save();
    }
    if (cr.t >= cr.dur + 0.4) life.crypt = null;
  }

  // ---- castle life (castle-life.ts): the tour, the events, the mysteries ---------------------------

  /** A castle visit begins: the court folk, this visit's mysteries and route (castle-gen.ts castleTour), the guard's word at the gate. */
  private keepStart(s: Inside, extra: number) {
    const g = this.game, prog = this.progress(), rec = this.townRec(), c = s.plan.castle, keep = s.map.keep;
    if (!c || !keep || !s.life) return;
    const ctx = keepCtx(s.plan, keep, DAY(), new Date().getHours(), heroNames);
    const spots = s.map.spots ?? [];
    // New to the party: rooms it has not stopped in yet (walking past a room's spot explores it, but is no visit).
    const v = keepVisit(ctx, s.map, s.map.stops.flatMap(st => st.kind === 'area' && st.room !== undefined && !roomSeen(rec, st.room) ? [st.room] : []));
    s.life.keep = v;
    s.life.folk = courtFolk(s.map, ctx, ctx.hour);
    const tour = castleTour(s.map, { explored: i => spotFound(prog, i), opened: i => chestTaken(prog, i), seen: i => featureSeen(rec, i), arrived: k => roomSeen(rec, k), cx: rec.cx, cv: rec.cv, crypt: rec.cf !== undefined, my: rec.my },
      hash(g.seed, hashId(s.plan.id), DAY()), { fit: true, extra, mysteries: v.mysteries });
    s.map.stops = tour.stops;
    s.visitMax = tour.max;
    const guard = s.map.npcs.find(n => n.say === 'gate');
    if (guard && !extra) s.bubble = { at: guard.at, lines: wrap(gateGreeting(ctx, !spots.some((_, i) => spotFound(prog, i)), hash(g.seed, hashId(s.plan.id), DAY() + 3)), 27, 5), t: 3 };
  }

  /** What a castle person says (their trade, the ruler, the walls, a whisper of a mystery still open); null: the town's chatter. */
  private keepTalk(npc: Floor['npcs'][number], h: number): string | null {
    const v = this.inside?.life?.keep, rec = v ? this.townRec() : null;
    if (!v || !rec) return null;
    return courtLine(npc, { ...v.ctx, gossip: v.mysteries.filter((_, k) => !solved(v.mysteries, rec.my, k)).map(m => m.gossip) }, h, npc.say ? sayLines(npc.say) : []);
  }

  /** A stop of the castle tour: the room's remark, the feature's event or the mystery's step, if it has one. True when it was ours. */
  private keepStop(stop: Stop): boolean {
    const s = this.inside!, v = s.life!.keep!, rec = this.townRec();
    if (stop.kind !== 'feature' && stop.kind !== 'area' && stop.kind !== 'talk' && stop.kind !== 'secret') return false;
    // A thing behind a wall still shut is out of reach: nothing happens from afar.
    if (stop.kind === 'feature' && Math.hypot(s.x - stop.at.x, s.y - stop.at.y) > 2.6) { s.wait = 0.1; return true; }
    const ev = stopEvent(v.ctx, s.map, v.mysteries, { my: rec.my, seen: i => featureSeen(rec, i), fresh: k => v.fresh.has(k), cx: rec.cx, calm: v.tally.fights > 0 }, stop, v.n++);
    if (ev) { this.keepPlay(ev, stop); return true; }
    if (stop.kind === 'area' && stop.room !== undefined) { markRoom(rec, stop.room); if (v.fresh.delete(stop.room)) v.tally.rooms++; }
    // A mystery's own door is not found by searching; a feature with nothing to say is passed by.
    if (stop.kind === 'feature' || (stop.kind === 'secret' && mysterySecrets(v.mysteries).has(stop.secret ?? -1))) { s.wait = 0.2; return true; }
    return false;
  }

  /** Play a castle event: the bubble, the effect, the sound; mark what it found; pay what it gives (once). */
  private keepPlay(ev: KeepEvent, stop: Stop) {
    const s = this.inside!, g = this.game, v = s.life!.keep!, rec = this.townRec();
    s.bubble = { at: ev.at ?? s.cell, lines: wrap(ev.line, 27, 5), t: ev.dur + 0.4 };
    const who = ev.at ? s.map.npcs.find(n => n.at.x === ev.at!.x && n.at.y === ev.at!.y) : undefined;
    if (who) { this.heard(who.name, who.role, [ev.line]); this.events.emit('npc_met', { castleId: s.plan.id, role: who.role, name: who.name }); }
    if (ev.note) s.note = { text: ev.note, t: 3.6 };
    if (ev.fx) addFx(v, ev.fx, ev.fxAt ?? stop.at, ev.fxTo);
    if (ev.sound) this.signals.sound(ev.sound as Sfx);
    if (ev.opens !== undefined) this.keepOpen(ev.opens);
    v.tally.events++;
    if (stop.kind === 'area' && stop.room !== undefined) { markRoom(rec, stop.room); if (v.fresh.delete(stop.room)) v.tally.rooms++; }
    let pay = ev.gain;
    const m = ev.mystery;
    if (m) {
      if (!markStep(rec, m.k, m.step)) pay = undefined;   // (already done: never twice)
      else {
        v.tally.steps++;
        if (m.opens !== undefined) this.keepOpen(m.opens);
        if (stop.kind === 'secret' && stop.secret !== undefined) this.keepOpen(stop.secret);
        if (m.solved) { v.tally.solved++; this.signals.sound('victory'); }
      }
      if (ev.feature !== undefined) markFeature(rec, ev.feature);
    } else if (ev.feature !== undefined) {
      // A feature's first look pays once, ever; gold, XP and finds come out of the day's town budget
      // (spent: it plays for fun and the first look waits for another day).
      if (pay && (pay.gold || pay.xpMin || pay.item) && !takeDaily(g.world!, DAY())) pay = undefined;
      else markFeature(rec, ev.feature);
    }
    const got = pay ? this.keepGain(pay, m?.title ?? s.map.rooms?.[stop.room ?? -1]?.name ?? s.plan.name) : '';
    if (m?.solved && pay) this.signals.toast({ title: `Mystery solved: ${m.title}`, detail: `${m.won}${got ? ` ${got}.` : ''} (${solvedCount(v.mysteries, rec.my)}/${v.mysteries.length} in ${s.plan.name})`, tone: 'level' });
    else if (got && !ev.note) s.note = { text: got, t: 4 };
    if (ev.fight) {
      v.tally.fights++;
      const at = ev.fight.at, open = [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [-1, -1]].map(([dx, dy]) => ({ x: at.x + dx, y: at.y + dy })).filter(c => passable(s.map, c.x, c.y) && (c.x !== s.cell.x || c.y !== s.cell.y));
      this.keepFight(open.length ? open : [at], ev.fight.foes, ev.fight.note, 'All quiet again');
      s.wait += ev.dur;
    } else s.wait = ev.dur;
    this.signals.save();
  }

  /** A castle event's result, through the game's own rewards. Returns what to say of it ("+120 G · HP full"). */
  private keepGain(p: Gain, why: string): string {
    const s = this.inside!, g = this.game, w = g.world!, parts: string[] = [];
    if (p.heal) {
      if ((g.hp ?? 1) < 1) { this.heroFloats.push({ text: 'HP full', color: '#9ff0c8', age: 0, x: 0, y: 0 }); parts.push('HP full'); }
      restoreParty(g, { revive: false }); this.jobs.load(g); this.resting = false;
    }
    if (p.gold) {
      const gold = liveGold(g, chestGold(g, p.gold));
      earnGold(g, gold, 'castle');
      this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0, x: 0, y: 0 });
      parts.push(`+${format(gold)} G`);
    }
    if (p.xpMin) {
      const xp = xpMinutesHere(g, p.xpMin);
      if (xp > 0) { earnXp(g, xp, 'castle'); this.rewardFloats.push({ text: xpFloatText(g, xp, format), color: '#9ff0c8', age: 0.15, x: 0, y: 9 }); parts.push(`+${format(xp)} XP`); }
    }
    if (p.item) { this.dropLoot(Math.max(1, lootTier(encounterLevel(this.placeLevel, partyPower(g)), hash(g.seed, hashId(s.plan.id), 77 + g.chests))), `${why}, ${s.plan.name}`, null, undefined, true); parts.push('a find'); }
    if (p.rep) this.gainRep(p.rep, 'activity');
    if (p.rest) {
      const now = Date.now(), until = now + p.rest * 60_000;
      if (!(w.rested && w.rested >= until)) { w.rested = until; parts.push(`fights pay ${Math.round(REST_BONUS * 100)}% more XP for ${p.rest} min`); }
    }
    if (p.rumour) {
      // Word of a real place: one a day from the keep's things (the towers and the ruler have their own).
      const prog = this.progress(), day = DAY();
      const [q] = prog.r === day ? [] : this.revealRumours(s.poi.p, 1, why);
      if (q) {
        prog.r = day;
        parts.push(`${q.name} added to the Map`);
        this.signals.toast({ title: `${why[0].toUpperCase()}${why.slice(1)}: ${q.name}`, detail: `${this.rumourText(q, s.poi.p)} · added to the Map`, tone: 'region' });
      }
    }
    return parts.join(' · ');
  }

  /** A secret door swings open (a mystery's lever, the water's door): found once, ever, like a searched one. */
  private keepOpen(k: number) {
    const s = this.inside!, g = this.game, rec = this.townRec();
    if (!s.map.keep?.secrets[k] || (rec.cx ?? 0) & (1 << k)) return;
    rec.cx = (rec.cx ?? 0) | secretBits(s.map, k);   // (a passage: both its doors)
    openSecret(s.map, k);
    s.art = renderFloor(s.map, s.plan.theme, hash(g.seed, hashId(s.plan.id), s.floor), false);
  }

  /** At the gate on the way out: the guard's last word (what is still to see), once. True while it is said. */
  private keepFarewell(): boolean {
    const s = this.inside!, v = s.life?.keep;
    if (!v || v.bye || s.regroup || s.fade) return false;
    v.bye = true;
    const guard = s.map.npcs.find(n => n.say === 'gate');
    if (!guard) return false;
    const prog = this.progress(), rec = this.townRec();
    const rooms = (s.map.spots ?? []).filter((_, i) => !spotFound(prog, i)).length;
    s.bubble = { at: guard.at, lines: wrap(gateFarewell(v.ctx, { rooms, mysteries: v.mysteries.length - solvedCount(v.mysteries, rec.my) }, hash(this.game.seed, hashId(s.plan.id), DAY() + v.n)), 27, 5), t: 2.4 };
    s.goal = null; s.wait = 1.8; s.advance = false;
    return true;
  }

  /** The action bar's second line in a keep: rooms found, then the mysteries (once every room is known, or one is under way). */
  private keepHud(head: string, found: number, spots: number): string {
    const v = this.inside?.life?.keep, my = this.townRec().my;
    const n = v?.mysteries.length ?? 0, done = v ? solvedCount(v.mysteries, my) : 0;
    if (found < spots) return `${head} · rooms ${found}/${spots}`;
    return n ? `${head} · mysteries ${done}/${n}` : `${head} · all ${spots} rooms`;
  }

  /**
   * Word of places further out (design §11.4): pick up to `n` places the party has not heard of (a bit
   * beyond what it knows, near `from`), add them to the Map as rumoured, and log what was said.
   * Returns the places.
   */
  revealRumours(from: V3, n: number, who: string): Place[] {
    const g = this.game, ex = this.explorer, w = g.world!;
    const out: Place[] = [];
    for (let k = 0; k < n; k++) {
      // Never the place the party is standing in (a town is not news to itself).
      const here = this.inside?.plan.id;
      const q = pickRumour(g.seed, from, id => id === here || ex.knows(id), hash(g.seed, (w.rumored?.length ?? 0) * 131 + ex.journal.length, k + 17));
      if (!q || !ex.addRumour(q.id)) break;
      out.push(q);
      const log = w.rumours ?? (w.rumours = []);
      log.push({ text: this.rumourText(q, from), who, place: this.inside?.plan.name ?? this.placeName, at: Date.now() });
      if (log.length > 12) log.splice(0, log.length - 12);
      this.events.emit('place_rumoured', { id: q.id, name: q.name, kind: q.kind });
    }
    if (out.length) this.signals.save();
    return out;
  }

  /** What a villager says about a place: its kind, the direction from `from` and roughly how far. */
  private rumourText(q: Place, from: V3) {
    const dir = compass(bearingBetween(from, q.p, this.planet.spawn));
    return rumourLine(this.game.seed, q.n * 31 + (this.game.world!.rumored?.length ?? 0), q, dir, daysFor(angle(from, q.p) * RADIUS), this.palette);
  }

  /**
   * A companion's small discovery in town (design §2.11): a keepsake, a few coins, or a rumour from
   * the person they were with. Toasted under the hero's name; rumours go through the quest talk hook
   * (so they can carry quest hints) and into the journal's "Heard in town" list.
   */
  private mateFind(e: FindEvent) {
    const s = this.inside!, g = this.game, w = g.world!;
    const who = heroNames[e.mate] ?? 'A companion';
    const town = hashId(s.plan.id), day = DAY();
    const r = hash(g.seed, town, day * 31 + e.mate * 7 + Math.floor(s.time));
    if (e.kind === 'gold') {
      const gold = liveGold(g, chestGold(g, 0.15));
      earnGold(g, gold, 'companion');
      this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0, x: 0, y: 0 });
      this.signals.toast({ title: `${who} found ${format(gold)} gold`, detail: `Spotted ${e.label}, glinting in the dust.` });
      this.signals.sound('coin');
    } else if (e.kind === 'item') {
      const thing = MATE_TRINKETS[r % MATE_TRINKETS.length];
      this.signals.toast({ title: `${who} found ${thing}`, detail: `Picked up ${e.label}. A keepsake for the road.` });
    } else {
      const npc = e.npc !== undefined ? s.map.npcs[e.npc] : undefined;
      if (!npc) return;
      let line = villagerLine(g.seed, town, e.npc!, day + 1 + e.mate, this.talkContext());
      try {
        const c = s.plan.castle;
        const h = this.interiorHooks.talk?.(npc.role, { id: s.plan.id, kind: s.plan.kind === 'town' ? 'town' : 'castle', name: s.plan.name, regionId: s.plan.region, ruler: c ? `${c.title} ${c.ruler}` : '', npc: npc.name });
        if (h?.line) line = h.line;
      } catch (err) { console.error('interior hook failed', err); }
      this.events.emit('npc_met', { castleId: s.plan.id, role: npc.role, name: npc.name });
      // Rev 7 (design §11.4): rumours reveal places further out; the line tells where.
      // One new place per town per day (design §11.4); later talk that day is ordinary gossip.
      const rec = interiorProgress(w, s.plan.id);
      const [q] = rec.r === day ? [] : this.revealRumours(s.poi.p, 1, npc.name);
      if (q) rec.r = day;
      if (q) {
        this.signals.toast({ title: `${who} heard of ${q.name}`, detail: `${npc.name}: "${this.rumourText(q, s.poi.p)}" · added to the Map`, tone: 'region' });
      } else {
        this.hear(line, this.talkContext().places);
        this.signals.toast({ title: `${who} heard a rumour`, detail: `${npc.name}: "${line}"`, tone: 'region' });
        const log = w.rumours ?? (w.rumours = []);
        log.push({ text: line, who: npc.name, place: s.plan.name, at: Date.now() });
        if (log.length > 12) log.splice(0, log.length - 12);
      }
    }
    this.signals.save();
  }

  /** The quest-locked house in every town opens once the party has finished a quest. */
  private townUnlocked() {
    try { return (this.interiorHooks.questsDone?.() ?? 0) >= 1; } catch { return false; }
  }
  private isExplored(i: number) { return spotFound(this.progress(), i); }
  /** Spot indices in this town not yet found (on any visit). */
  private unexplored() {
    const spots = this.inside?.map.spots ?? [];
    return spots.map((_, i) => i).filter(i => !this.isExplored(i));
  }

  /** Mark spots the leader or a companion is standing at (within a tile); chests by ladders open; full exploration pays out. */
  private exploreTick() {
    const s = this.inside!, m = s.map, spots = m.spots!, prog = this.progress();
    prog.xn = spots.length;
    const heroes: { i: number; x: number; y: number }[] = [{ i: 0, x: s.x, y: s.y }, ...(s.mates ?? []).map(mt => ({ i: mt.i, x: mt.x, y: mt.y }))];
    spots.forEach((sp, k) => {
      if (spotFound(prog, k)) return;
      const who = heroes.find(h => Math.abs(h.x - sp.at.x) < 1.05 && Math.abs(h.y - sp.at.y) < 1.05);
      if (!who) return;
      markSpot(prog, k);
      const n = spots.filter((_, j) => spotFound(prog, j)).length;
      const name = heroNames[who.i] ?? 'The party';
      s.note = { text: `${name}: ${sp.name}`, t: 3 };
      this.events.emit('npc_met', { castleId: s.plan.id, role: 'villager', name: sp.name });
      if (sp.chest !== undefined) {
        if (!chestTaken(prog, sp.chest)) {
          takeChest(prog, sp.chest);
          this.signals.sound('chest');
          const lvl = encounterLevel(this.placeLevel, partyPower(this.game));
          this.dropLoot(Math.max(1, lootTier(lvl, hash(this.game.seed, hashId(s.plan.id), k))), `${name} found a chest ${sp.name}`, null, undefined, true);
        }
      }
      if (n === spots.length && !prog.xr) {
        prog.xr = 1;
        const lvl = encounterLevel(this.placeLevel, partyPower(this.game));
        const gold = liveGold(this.game, chestGold(this.game, 1 + spots.length / 16));
        earnGold(this.game, gold, 'explore');
        this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0, x: 0, y: 0 });
        this.signals.sound('victory');
        if (m.keep) {
          // The castle's own keepsake, and the crown's blessing: fights pay a little more XP for a while.
          const w = this.game.world!, now = Date.now();
          w.rested = Math.max(w.rested && w.rested > now ? w.rested : now, now + KEEP_BLESSING_MIN * 60_000);
          this.signals.toast({ title: `${s.plan.name} fully explored!`, detail: `Every room found (${spots.length}/${spots.length}). The ${s.plan.castle?.title ?? 'ruler'} gives you ${m.keep.relic} and ${format(gold)} gold. The crown's blessing: fights pay ${Math.round(REST_BONUS * 100)}% more XP for ${KEEP_BLESSING_MIN} min.`, tone: 'level' });
        } else this.signals.toast({ title: `${s.plan.name} fully explored!`, detail: `Every corner found (${spots.length}/${spots.length}). The townsfolk chip in ${format(gold)} gold.`, tone: 'region' });
      }
      this.signals.save();
    });
  }

  /**
   * The app went to the background (or is closing): a town or castle visit ends at once, so time
   * away is never spent standing in town. The party is put back outside the gate, regrouped.
   */
  suspend() {
    const s = this.inside;
    if (!s || s.plan.kind === 'dungeon' || this.battle) return;
    this.exitInterior(true);
  }

  /** Inside a dungeon (or a fight in one): the visit catchUpInterior plays on while the app is away. */
  get inDungeon() { return !!this.inside && this.inside.plan.kind !== 'town' && this.inside.plan.kind !== 'castle' && this.inside.plan.kind !== 'site'; }

  /**
   * Todd 2026-12-13 ("would it just freeze here forever until I checked?"): time away inside a
   * dungeon, the app in the background or closed, is played on live, as if the screen were on:
   * the fights, the floors, the boss (no tap needed: BOSS_AUTO), its reward and quest credit (the
   * same events as live play), and the way out. At most CATCHUP_MAX game seconds; sounds and music
   * stay quiet meanwhile. Returns the seconds used: the rest of the absence is the offline walk's
   * (economy.settleAbsence), which then goes on from outside toward whatever the quests point at next.
   */
  catchUpInterior(seconds: number): number {
    if (!this.inDungeon || !(seconds > 0)) return 0;
    const lim = Math.min(seconds, CATCHUP_MAX), sig = this.signals, sound = sig.sound, music = sig.music;
    sig.sound = () => {}; sig.music = () => {};
    const from = this.inside!.plan.name;
    let t = 0;
    try {
      while (t < lim && (this.inside || this.defeat)) { this.update(CATCHUP_DT, 0); t += CATCHUP_DT; }
    } finally { sig.sound = sound; sig.music = music; }
    this.decide('away', `caught up ${t.toFixed(0)} s in ${from}: ${this.inside ? `still inside (${this.floorLabel()})` : 'back outside'}`);
    this.signals.save();
    return t;
  }

  /** Someone said this to the party: every one of `places` it names is known by name from now on (known-names.ts). */
  private hear(line: string, places: readonly { id: string; name: string }[]) {
    let news = false;
    // (The final dungeon is the story's to tell.)
    for (const q of places) if (q.id !== STARFORGE_ID && line.includes(q.name) && this.explorer.addRumour(q.id)) news = true;
    if (news) this.signals.save();
    return line;
  }

  /** The shelves the leader will read at after the librarian (books.ts), once a day in each library. */
  private libraryReads(stop: Stop): Cell[] {
    return this.townRec().bk === DAY() ? [] : shelvesBy(this.inside!.map, stop.at, BOOKS_PER_VISIT);
  }

  /** At a shelf with a book open: it tells of the nearest landmark the party does not know, else of a place further out. */
  private readBook(at: Cell) {
    const s = this.inside!, g = this.game, w = g.world!, from = s.poi.p, who = `a book in the library of ${s.plan.name}`;
    this.townRec().bk = DAY();
    const near = this.walkChart.pois.filter(q => q.kind === 'landmark' && !nameKnown(g, q.id))
      .sort((a, b) => angle(a.p, from) - angle(b.p, from))[0];
    const q = near ?? this.revealRumours(from, 1, who)[0];
    const h = hash(g.seed, hashId(s.plan.id), DAY() * 8 + (s.reads?.length ?? 0));
    const line = bookLine(h, q && { name: q.name, what: KIND_WORD[q.kind] ?? 'a place', here: s.plan.name,
      dir: compass(bearingBetween(from, q.p, this.planet.spawn)), far: near ? 'a short walk away' : farWords(daysFor(angle(from, q.p) * RADIUS)) });
    if (near) {
      this.explorer.addRumour(near.id);
      // Not a place the Map lists until it is found: the page goes into "Heard in town".
      const log = w.rumours ??= [];
      log.push({ text: line, who, place: s.plan.name, at: Date.now() });
      if (log.length > 12) log.splice(0, log.length - 12);
    }
    s.bubble = { at: { x: at.x, y: at.y - 1 }, lines: wrap(line, 27, 6), t: READ_SECS };
    s.note = { text: near ? `Read about ${near.name}` : q ? `${q.name} added to the Map` : 'Reading', t: READ_SECS };
    s.reading = true;
    s.wait = READ_SECS; s.advance = false;
    this.signals.sound(q ? 'region' : 'select');
    this.signals.save();
  }

  /** What villagers can gossip about: places in view with a compass direction, a shard if one is near. */
  private talkContext() {
    const s = this.inside!, p = s.poi.p;
    const dirTo = (q: V3) => compass(bearingBetween(p, q, this.planet.spawn));
    const places: { id: string; name: string; kind: TalkContext['places'][number]['kind']; dir: string }[] = [];
    let shard: string | undefined;
    for (const q of this.walkChart.pois) {
      if (q.id === s.poi.id || angle(q.p, p) * RADIUS < 3) continue;
      if (q.kind === 'shard' && !this.shardTaken(q)) shard = dirTo(q.p);
      else if ((q.kind === 'dungeon' || q.kind === 'castle' || q.kind === 'wreck' || q.kind === 'lair') && !this.game.world!.interiors?.[q.id]?.b) places.push({ id: q.id, name: q.name, kind: q.kind, dir: dirTo(q.p) });
      else if (q.kind === 'landmark' && !this.explorer.known(q.id)) places.push({ id: q.id, name: q.name, kind: 'wonder', dir: dirTo(q.p) });
    }
    // [t416u] Port folk hint at the secret isle (until the party has found it).
    const hint = s.plan.theme === 'port' && !this.explorer.known(ISLE_ID) ? isleHint(this.game.seed, p) : null;
    const isle = hint ? { dir: compass(hint.bearing), days: daysFor(hint.tiles) } : undefined;
    return { region: this.planet.regions[s.plan.region]?.name ?? this.placeName, places: places.slice(0, 6), shard, port: s.plan.theme === 'port', isle };
  }

  /** t381u: the next armory the party has heard of but not walked into (null when all are visited). */
  nextArmory() {
    const st = armoryState(this.game);
    if (st.visited >= MAX_TIER) return null;
    return armoryOf(this.game.seed, Math.max(st.visited + 1, 1));
  }

  /** t381u: hold the town visit while the armory shop is open (main.ts), at most ARMORY_HOLD seconds. */
  shopHold = 0;

  /** t381u: walked into armory N: visited, and the next armory is heard of (rumour, journal, toast). */
  private visitArmory(tier: number) {
    const g = this.game, st = armoryState(g), w = g.world!;
    if (tier <= st.visited) return;
    st.visited = tier;
    st.known = Math.max(st.known, tier);
    const next = armoryOf(g.seed, tier + 1);
    if (next && st.known < tier + 1) {
      st.known = tier + 1;
      this.explorer.addRumour(next.place.id);
      const away = Math.round(angle(this.pos, next.place.p) * RADIUS);
      const text = `The armory at ${next.place.name} sells Tier ${tier + 1} gear, about ${away.toLocaleString('en-US')} pace${away === 1 ? '' : 's'} from here.`;
      const log = w.rumours ?? (w.rumours = []);
      log.push({ text, who: 'the smith', place: this.inside?.plan.name ?? this.placeName, at: Date.now() });
      if (log.length > 12) log.splice(0, log.length - 12);
      this.events.emit('place_rumoured', { id: next.place.id, name: next.place.name, kind: next.place.kind });
      this.signals.toast({ title: `Rumour: an armory at ${next.place.name}`, detail: `The smith says it sells Tier ${tier + 1} gear. It is on your Map now.`, tone: 'region' });
    }
    this.signals.save();
  }

  /** t381u: at armory N's counter: the shop opens (or, with auto-buy on, the party buys what it can afford). */
  private armoryCounter(tier: number, keeper: { name: string; at: Cell }) {
    const s = this.inside!, g = this.game, st = armoryState(g);
    this.visitArmory(tier);
    const first = st.seen < tier;
    st.seen = Math.max(st.seen, tier);
    const line = keeperLine(tier, first);
    s.bubble = { at: keeper.at, lines: wrap(line, 27, 5), t: 3.5 };
    // Nothing here beats what the party carries (e.g. the home armory on a new game, Tier 1 = the
    // starting gear): the keeper's line, then on (no 90 s wait at an empty counter on the quest walk).
    const disc = repDiscount(repTier(this.townRec().rep));
    if (!armoryStock(g, tier).length) { s.wait = 3; return; }
    if (st.auto) {
      const gs0 = tele.gearScore(g), gold0 = g.gold;
      const bought = autoBuy(g, tier, disc);
      tele.armoryVisit(g, tier, bought.length ? 'auto_bought' : 'auto_none');   // [analytics]
      if (bought.length) tele.armoryBuy(g, bought[0], tier, gold0 - g.gold, 'auto', gs0);
      if (bought.length) {
        this.signals.sound('loot');
        this.signals.toast({ title: `Bought ${bought.length} Tier ${tier} item${bought.length > 1 ? 's' : ''}`, detail: `At ${s.plan.name} (auto-buy is on in Settings)`, gear: bought[0], tone: 'loot' });
        this.signals.save();
      }
      s.wait = 3;
      return;
    }
    tele.armoryVisit(g, tier, first ? 'shop_first' : 'shop');   // [analytics]
    s.wait = 1;   // then on, once the shop is closed
    this.shopHold = this.signals.armoryShop ? ARMORY_HOLD : 0;
    this.signals.armoryShop?.({ tier, town: s.plan.name, keeper: keeper.name, line, first, discount: disc });   // (nobody playing: main.ts ends the hold)
  }

  private buyOffer() {
    const s = this.inside!, g = this.game, o = s.offer!;
    if (g.gold < o.price) {
      this.signals.toast({ title: 'Not enough gold', detail: `${o.label.replace(/^Buy /, '').replace(/ · .*/, '')} costs ${format(o.price)} gold.` });
      return;
    }
    const gs0 = tele.gearScore(g);
    g.gold -= o.price;
    ledger('gold', -o.price, 'armory', g.gold);   // [analytics]
    loot(g, o.slot, o.tier, true);
    tele.armoryBuy(g, o.slot, o.tier, o.price, 'offer', gs0);   // [analytics]
    const prog = this.progress();
    prog.bought = (prog.bought ?? 0) | o.bit;
    if (o.rare) { this.townRec().rm = DAY(); if (s.life) s.life.rare = null; }
    s.offer = null;
    s.wait = Math.min(s.wait, 0.8);
    this.signals.sound('loot');
    this.signals.toast({ title: 'New gear equipped!', detail: `Bought at ${s.plan.name} · Tier ${o.tier}`, gear: o.slot, tone: 'loot' });
    this.signals.save();
  }

  private interiorChest() {
    const s = this.inside!, g = this.game;
    g.chests++;
    const lvl = this.interiorLevel();
    const tier = Math.max(1, lootTier(lvl, hash(g.seed, g.chests, 3)));
    if (hash(g.seed, g.chests, 19) % 4 === 0) this.dropLoot(tier, `Chest on ${this.floorLabel()} of ${s.plan.name}`, null, undefined, true);
    else {
      const gold = liveGold(g, chestGold(g, CHEST_GOLD_BONUS * 0.8 * (1 + 0.25 * this.depth())));
      earnGold(g, gold, 'dungeon_chest');
      this.reveal({ tier, chestTier: tier, reward: { kind: 'gold', text: `+${format(gold)} gold` }, to: 'gold', p: null }, gold);
      this.gemChest();
      tele.chest(g, 'gold', gold, 'dungeon');   // [analytics]
    }
    // World rev 7 (design §11.4): about one dungeon chest in four holds an old map of somewhere further out.
    if (hash(g.seed, g.chests, 23) % 4 === 0) {
      const [q] = this.revealRumours(s.poi.p, 1, `an old map in ${s.plan.name}`);
      if (q) this.signals.toast({ title: `An old map: ${q.name}`, detail: `Found in a chest · added to the Map`, tone: 'region' });
    }
    this.signals.save();
  }

  /**
   * Pre-boss check (walls / retreat): at the boss door, a party under WALL_RATIO power/threat does
   * not go in; it climbs back out (progress kept) and trains on the overworld first.
   */
  private bossTooStrong() {
    const ratio = powerRatio(partyPower(this.game), this.interiorLevel('boss'));
    if (ratio >= WALL_RATIO) return false;
    this.inside!.atBoss = false;
    this.leaveInterior({ title: 'Too dangerous, training first', detail: `${this.bossName()} is too strong for now. The party trains outside; progress is kept.`, tone: 'boss' });
    return true;
  }

  private interiorFight(kind: 'fight' | 'mini' | 'boss') {
    const s = this.inside!, g = this.game;
    const pal = this.insideLand(), info = REGIONS[pal];
    if (kind === 'fight') {
      const roll = hash(g.seed, this.spawnCount++, 71);
      // [t416u] dungeon fights are the land's own locals
      const m = memberOf(pal, roll, roll);
      const archetype = info.roster[roll % info.roster.length];
      const level = this.interiorLevel();
      const foe: Target = {
        p: this.pos, look: m?.look ?? { archetype, hue: info.hue[roll % info.roster.length], size: 1, seed: roll },
        name: m?.name ?? wildName(ADJECTIVES[pal][roll % 4], archetype), boss: false, level, interior: 'fight',
      };
      // [groups] A mix of loners and groups, more and bigger the deeper the floor (Todd 2027-01-02).
      const n = dungeonGroupSize(level, this.depth(), hash(g.seed, this.spawnCount, 913), g.totalKills < 6);
      if (n > 1) this.rollGroup(foe, n, roll, pal);
      this.startBattle(foe);
    } else if (kind === 'mini') {
      const look = this.bossLook('mini');
      const kind = speciesById(look.species)?.name ?? foeName(look.archetype), cap = s.map.captain ?? `${kind} Captain`;
      const level = this.interiorLevel('mini'), foe: Target = { p: this.pos, look, name: kind, boss: false, level, interior: 'mini' };
      const adds = captainAdds(level);
      if (adds) this.rollGroup(foe, 1 + adds, look.seed, pal);
      foe.name = cap;   // the captain keeps its title; its pack goes by their kind
      if (foe.group) foe.group[0].name = cap;
      this.startBattle(foe);
      this.signals.toast({ title: 'A mini-boss blocks the stairs', detail: `${cap} · ${this.floorLabel()}`, tone: 'boss' });
    } else {
      this.startBattle({ p: this.pos, look: this.bossLook('boss'), name: this.bossName(), boss: true, level: this.interiorLevel('boss'), interior: 'boss' });
    }
    // Dungeons: no cut. Foes come at the party from where it met them; the other heroes run in.
    const b = this.battle, sq = s.squad;
    if (b && sq) {
      const m = s.map, L = sq.w[sq.lead(m)];
      const src = kind === 'mini' && m.miniBoss ? m.miniBoss : kind === 'boss' && m.boss ? m.boss : { x: L.x + L.dir * 1.5, y: L.y - 1.2 };
      const at = this.inScreen(src.x, src.y), fk = (kind === 'fight' ? 0.5 : kind === 'mini' ? 0.38 : 0.3) * s.view.z;
      this.foeFrom = b.foes.map((_, j) => ({ x: at.x + (j - (b.foes.length - 1) / 2) * 12, y: at.y - (j % 2) * 6, k: fk }));
    }
  }

  /** A map position (tiles) in a squad interior, on screen (as last drawn). */
  private inScreen(x: number, y: number) {
    const v = this.inside!.view;
    const zx = (v.ox + (x + 0.5) * TILE) * v.z, zy = (v.oy + (y + 1) * TILE - 1) * v.z;
    return { x: (zx - v.px) * v.zk + v.px, y: (zy - v.py) * v.zk + v.py };
  }

  private interiorWon(b: Battle, lvl: number) {
    const s = this.inside!, g = this.game, prog = this.progress();
    if (b.foe.interior === 'mini') {
      if (this.inForge) prog.mf = (prog.mf ?? 0) | 1 << s.floor; else prog.m = 1;
      const gold = liveGold(g, chestGold(g, 1.2)), xp = Math.round(xpMinutes(g, XP_MINUTES.miniBoss) * xpGap(g, lvl));
      earnGold(g, gold, 'dungeon'); earnXp(g, xp, 'dungeon', livingOf(g));
      this.rewardFloats.push({ text: xpFloatText(g, xp, format), color: xp > 0 ? '#9ff0c8' : '#b8b8c8', age: 0.15, x: 0, y: 9 });
      this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0.3, x: 0, y: 18 });
    } else if (b.foe.interior === 'boss') {
      const echo = this.inForge && !!prog.b;
      if (!echo) prog.b = Date.now();
      if (this.inForge) { prog.rd = DAY(); prog.rb = 1; }
      s.atBoss = false; s.goal = null;
      this.signals.music('overworld');
      const gold = liveGold(g, bossGold(g)), xp = Math.round(xpMinutes(g, XP_MINUTES.dungeonBoss) * xpGap(g, lvl));
      earnGold(g, gold, 'dungeon'); earnXp(g, xp, 'dungeon', livingOf(g));
      g.chests++;
      this.rewardFloats.push({ text: xpFloatText(g, xp, format), color: xp > 0 ? '#9ff0c8' : '#b8b8c8', age: 0.15, x: 0, y: 9 });
      this.dropLoot(Math.max(1, tierCap(lvl)), `Treasure of ${s.plan.name}`, null, undefined, true);
      this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0.3, x: 0, y: 18 });
      this.events.emit('boss_defeated', { id: s.plan.id, name: b.foe.name, regionId: s.plan.region, sea: false, level: lvl, dungeon: s.plan.id });
      this.events.emit('dungeon_cleared', { id: s.plan.id, name: s.plan.name, regionId: s.plan.region, theme: s.plan.theme, floors: s.plan.floors });
      if (s.poi.kind === 'wreck') this.events.emit('wreck_cleared', { id: s.plan.id, name: s.plan.name, regionId: s.plan.region });
      track('dungeon_clear', { theme: s.plan.theme, floors: s.plan.floors });
      if (echo) this.signals.toast({ title: 'The echo fades', detail: `+${format(xp)} XP, +${format(gold)} gold and treasure. The forge stirs again tomorrow.`, tone: 'region' });
      else this.signals.toast({ title: `${s.plan.name} cleared!`, detail: `+${format(xp)} XP, +${format(gold)} gold and the boss's treasure. The portal leads out.`, tone: 'region' });
    }
  }

  /** When Leave was first tapped in a dungeon (world clock), waiting for the confirming tap. */
  private leaveAsked = -Infinity;

  /** A tap on the world canvas (logical 180x320 coordinates). Returns true when it was used. */
  tap(x: number, y: number, cssPerUnit = 2): boolean {
    if (this.vscene) return this.tapVehicleScene();
    const s = this.inside;
    if (!s && this.skipArrival()) { this.ripples.push({ x, y: y + Math.round(this.lift), t: 0, color: RING.place }); return true; }
    if (!s && this.campScene.skip()) return true;   // GB-137: tap to get up from the fire (the rest goes on)
    if (!s && this.skipChat()) return true;
    if (!s) return this.tapView(x, y + Math.round(this.lift), cssPerUnit);   // the frame is drawn lifted
    if (s.fade || this.defeat) return false;
    const hit = (r: { x: number; y: number; w: number; h: number }) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
    if (hit(LEAVE_BTN)) {
      if (this.battle) return true;
      if (s.plan.kind === 'dungeon' && !s.regroup) {
        const since = this.clock - this.leaveAsked;
        if (since < LEAVE_DOUBLE_S) return true;
        if (since > LEAVE_CONFIRM_S) { this.leaveAsked = this.clock; this.signals.sound('select'); return true; }
        this.leaveAsked = -Infinity;
      }
      this.leaveInterior({ title: `Left ${s.plan.name}`, detail: s.plan.kind === 'dungeon' ? 'Progress and opened chests are kept.' : 'Come back any time.' }, !!s.regroup);
      return true;
    }
    if (s.offer && hit(OFFER_BTN)) { this.buyOffer(); return true; }
    if (hit(BAR)) return true;
    if (s.regroup) return false;   // walking to the gate: Leave again to go now
    // Big castles: a tap while the party lingers (a talk, a chest, the view) hurries it along.
    if (!this.battle && s.map.keep && s.wait > 0.6 && !s.offer && !s.life?.crypt && this.shopHold <= 0) { s.wait = 0.25; if (s.life?.view) s.life.view.dur = Math.min(s.life.view.dur, s.life.view.t + 0.5); return true; }
    if (!this.battle) {
      // Tap an NPC (its sprite stands on its tile and the one above).
      const tx = Math.floor((x / IN_ZOOM - s.cam.ox) / TILE), ty = Math.floor((y / IN_ZOOM - s.cam.oy) / TILE);
      const i = s.map.npcs.findIndex(n => n.at.x === tx && (n.at.y === ty || n.at.y === ty + 1));
      if (i >= 0) {
        s.talkTo = i; s.goal = null; s.route = []; s.wait = 0; s.offer = null; s.advance = false;
        return true;
      }
      // [quest interiors] Tap open floor: the leader walks there, looks about, and carries on.
      if (!s.squad && passable(s.map, tx, ty) && (tx !== s.cell.x || ty !== s.cell.y)) {
        const goal: Goal = { kind: 'spot', at: { x: tx, y: ty } };
        const route = pathTo(s.map, s.cell, goal.at);
        if (route.length) { s.goal = goal; s.route = route; s.wait = 0; s.offer = null; s.advance = false; return true; }
      }
    }
    if (s.atBoss && !this.battle) { this.faceBoss(); return true; }
    return false;
  }

  /** "Tap to face <boss>" answered (a tap, or BOSS_AUTO seconds without one): the boss fight, unless the boss is far too strong. */
  private faceBoss() {
    const s = this.inside;
    if (!s?.atBoss || this.battle) return;
    s.atBoss = false;
    if (this.bossTooStrong()) return;
    this.interiorFight('boss');
  }

  // ---- town and castle life (town-life.ts) ----------------------------------------------------

  /** This place's town-life record (reputation, activities, secrets...), repaired if a save damaged it. */
  private townRec() { return cleanRec(this.progress()); }

  /** Reputation here: gain it, and say so when a new tier is reached. */
  private gainRep(n: number, why: 'visit' | 'quest' | 'activity' | 'errand') {
    const s = this.inside;
    if (!s || (s.plan.kind !== 'town' && s.plan.kind !== 'castle')) return;
    const rec = this.townRec();
    if (why === 'visit' && !visitRep(rec, DAY())) return;
    const { from, to } = why === 'visit' ? { from: repTier((rec.rep ?? 0) - n), to: repTier(rec.rep) } : addRep(rec, n);
    if (to > from) {
      this.signals.sound('upgrade');
      const perks = to >= 2 && s.plan.kind === 'town' ? ` Armory prices ${Math.round(repDiscount(to) * 100)}% off here.` : '';
      this.signals.toast({ title: `${s.plan.name}: ${REP_NAMES[to]}`, detail: `Your name is getting about.${perks}`, tone: 'region' });
    }
  }

  private emptyLife(s: Inside, decor: Decor[] = []): Life {
    return { acts: [], secrets: [], folk: [], decor, rare: null, play: null, crierT: 6, crierK: 0, emote: null, emoteT: 2, ctx: this.chatCtx(s) };
  }

  /** What villagers know about the party here (level, quests, region, hour, reputation). */
  private chatCtx(s: Inside): ChatCtx {
    const g = this.game, w = g.world!;
    let quests = 0;
    try { quests = this.interiorHooks.questsDone?.() ?? 0; } catch { /* optional module */ }
    const rec = cleanRec(interiorProgress(w, s.plan.id));
    return {
      town: s.plan.name, region: this.planet.regions[s.plan.region]?.name ?? this.placeName, level: partyLevel(g), quests, lastQuest: w.lastQuest,
      tier: repTier(rec.rep), hour: new Date().getHours(), port: s.plan.theme === 'port', castle: s.plan.kind === 'castle',
      inn: s.map.buildings?.find(b => b.kind === 'inn')?.name,
    };
  }

  /**
   * A town or castle comes alive: today's activities (each a stop on the route, played once a day for
   * a reward), secret stashes, the townsfolk for this hour, the crier, and now and then the rare
   * merchant. Castles get their decor (torches flicker live).
   */
  private setupLife(s: Inside) {
    const g = this.game, m = s.map, day = DAY(), rec = this.townRec();
    const life = this.emptyLife(s, m.rooms ? castleDecor(m) : []);
    s.life = life;
    if (s.plan.kind !== 'town') return;
    life.acts = townActivities(m, s.plan);
    life.secrets = townSecrets(m, s.plan);
    life.folk = spawnFolk(m, s.plan, life.ctx.hour);
    const stall = rec.rm === day || !rareMerchantToday(g.seed, s.plan.id, day, repTier(rec.rep)) ? null : rareStall(m, life.acts);
    if (stall) life.rare = { ...stall, name: RARE_MERCHANT_NAMES[hash(g.seed, hashId(s.plan.id), day) % RARE_MERCHANT_NAMES.length] };
    life.ctx.activities = life.acts.map(a => a.kind);
    life.ctx.rare = !!life.rare;
    if (partyLevel(g) < 2) { life.rare = null; life.ctx.rare = false; }
    this.planTour(s, !!(s.quest && !s.quest.done));
  }

  /**
   * This visit's walk (town-tour.ts): a town with a lot still to see is seen whole, with a night at the inn last;
   * else new places first, inside the time budget. A quest visit first keeps to the quest's people (it has its own
   * route: the tour is only the way out, and the armory in an armory town), and is planned again from where the
   * party stands once they are done (questReached). A brand-new party's first stroll (the opening hometown walk)
   * has no shows and no long stay: they start once everyone has a level under their belt.
   */
  private planTour(s: Inside, quest: boolean) {
    const g = this.game, m = s.map, day = DAY(), rec = this.townRec(), life = s.life!, green = partyLevel(g) < 2;
    const extras: TourExtra[] = [];
    if (!quest && !green) {
      // Activities not played today join the walk (if all were, one plays again just for fun), the rare
      // merchant always, and the hooded stranger on the days he is about.
      const fresh = life.acts.map((a, k) => ({ a, k })).filter(o => rec.a?.[o.a.kind] !== day);
      // One show a visit comes before new places (a different one each day); the others only once the new places are in.
      fresh.forEach((o, j) => extras.push({ stop: { at: o.a.at, kind: 'activity', act: o.k }, dwell: o.a.dur + 2.4, rank: j === day % fresh.length ? 2.5 : 1 }));
      if (!fresh.length && life.acts.length) extras.push({ stop: { at: life.acts[0].at, kind: 'activity', act: 0 }, dwell: life.acts[0].dur + 2.4, rank: 0 });
      if (life.rare) extras.push({ stop: { at: life.rare.at, kind: 'rare' }, dwell: 6.2, rank: 3 });
      const hood = strangerSpot(m, g.seed, s.plan.id, day);
      if (hood) {
        life.stranger = hood.at;
        life.folk.push(strangerFolk(hood.at));
        if (rec.st?.hd !== day) extras.push({ stop: { at: hood.stand, kind: 'feature', feature: STRANGER_STOP }, dwell: 6, rank: 3 });
      }
    }
    m.stops = life.sights ??= m.stops;   // (all of them: a quest visit plans twice)
    const tour = townTour(m, { rec, seed: g.seed, town: s.plan.id, day, kills: g.totalKills, armory: !!s.plan.armory, questOnly: quest, extras, salt: g.totalKills + g.chests, from: s.cell, short: green });   // (the game's own count, not the clock: the same save plans the same walk)
    m.stops = tour.stops; s.stop = 0;
    if (quest) return;
    // (A long stay ends when its walk does: scenes run longer than planned, so its time is only a generous limit.)
    s.visitMax = s.time + (tour.stay ? tour.budget * 1.6 + 90 : tour.budget);
    s.stay = tour.stay ? { mix: s.time + STAY_MIX, night: false } : null;
    if (s.stay) g.world!.inside!.stay = 1;
  }

  /**
   * A town stop with a scene of its own (town-venues.ts): the lines play a bubble at a time (lifeTick), and what
   * the place gives is paid near the end. False: the stop is the World's own (the inn's rest, a villager's chat).
   */
  private townScene(stop: Stop): boolean {
    const s = this.inside!, g = this.game, w = g.world!, m = s.map, life = s.life;
    if (!life || stop.kind === 'exit' || stop.kind === 'activity' || stop.kind === 'rare' || stop.kind === 'hidden') return false;
    if (s.quest && (!s.quest.done || stop.kind === 'talk' && s.quest.order.includes(stop.npc!))) return false;   // the quest's people have their own say
    const rec = this.townRec(), day = DAY(), hooded = stop.kind === 'feature' && stop.feature === STRANGER_STOP;
    if (!hooded) markSeen(m, rec, stop);
    const out = visitStop(m, stop, { seed: g.seed, town: s.plan.id, name: s.plan.name, day, hour: life.ctx.hour, kills: g.totalKills, rec, budget: dailyLeft(w, day), salt: Math.floor(s.time / 20) });
    if (!out?.beats.length) return false;
    const perk = settleVenue(rec, out, day, () => takeDaily(w, day));
    const npc = stop.npc !== undefined ? m.npcs[stop.npc] : undefined;
    const thing = out.thingAt ?? (hooded ? life.stranger : stop.kind === 'feature' ? m.features?.[stop.feature!]?.at : undefined) ?? stop.at;
    // (A place with nobody behind the counter, a warehouse: the voice comes from among the crates, a step further in.)
    const keeper = out.keeperAt ?? npc?.at ?? (stop.kind === 'venue' ? { x: stop.at.x, y: stop.at.y - 1 } : thing), lead = { ...s.cell };
    let mapNote: string | null = null;
    const beats = out.beats.map(b => {
      let text = b.text;
      if (text === '{rumour}') {
        // Word of a real place nobody has told the party of yet (added to the Map); else the place's own shrug.
        const [q] = perk?.rumour ? this.revealRumours(s.poi.p, 1, npc?.name ?? s.plan.name) : [];
        text = q ? this.rumourText(q, s.poi.p) : out.noRumour ?? 'Nothing new today.';
        if (q) mapNote = `${q.name} added to the Map`;
      }
      return { at: b.who === 'lead' ? lead : b.who === 'keeper' ? keeper : thing, text, t: b.t, ...(b.who === 'keeper' && npc ? { who: { name: npc.name, role: npc.role } } : {}) };
    });
    if (npc) { this.events.emit('npc_met', { castleId: s.plan.id, role: npc.role, name: npc.name }); track('npc_talk', { role: npc.role, kind: s.plan.kind }); }
    life.scene = { beats, k: -1, t: 0, fx: out.fx, fxAt: thing, pay: perk || out.note || mapNote ? () => this.venuePay(perk ?? {}, out, mapNote) : null };
    if (out.sound && !perk) this.signals.sound(out.sound);
    s.wait = beats.reduce((n, b) => n + b.t, 0) + 0.3;
    if (out.story || out.once || perk) this.signals.save();
    return true;
  }

  /** What a town scene gives: small things, through the same helpers as the inn, the chests and the shows. */
  private venuePay(p: Perk, out: VenueOut, mapNote: string | null) {
    const s = this.inside!, g = this.game, parts: string[] = [];
    if (p.heal) {
      if ((g.hp ?? 1) < 1) this.heroFloats.push({ text: 'HP full', color: '#9ff0c8', age: 0, x: 0, y: 0 });
      restoreParty(g, { revive: false }); this.jobs.load(g); this.resting = false;
    }
    if (p.rest) { g.world!.rested = Math.max(g.world!.rested ?? 0, Date.now() + REST_MINUTES * 60_000); parts.push('Well rested'); }
    if (p.gold) {
      const gold = liveGold(g, chestGold(g, p.gold));
      earnGold(g, gold, 'activity');
      this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0, x: 0, y: 0 });
      parts.push(`+${format(gold)} G`);
    }
    if (p.xpMin) {
      const xp = xpMinutesHere(g, p.xpMin);
      if (xp > 0) { earnXp(g, xp, 'activity'); this.rewardFloats.push({ text: xpFloatText(g, xp, format), color: '#9ff0c8', age: 0.15, x: 0, y: 9 }); parts.push(`+${format(xp)} XP`); }
    }
    if (p.item) this.dropLoot(Math.max(1, lootTier(encounterLevel(this.placeLevel, partyPower(g)), hash(g.seed, hashId(s.plan.id), DAY() + 311))), out.note ?? `A find in ${s.plan.name}`, null, undefined, true);
    if (p.rep) this.gainRep(p.rep, 'activity');
    // The bar's second line is short: the place's own note (the gold and XP float up on their own), else the sums.
    const note = mapNote ?? out.note ?? parts.join(' ');
    if (note) s.note = { text: note, t: 3.6 };
    this.signals.sound(mapNote ? 'region' : out.sound ?? (p.gold || p.item ? 'coin' : p.heal || p.rest ? 'heal' : 'xp'));
    this.signals.save();
  }

  /** Per frame: townsfolk walk, the crier shouts, NPCs emote, stashes turn up, the activity show runs. */
  private lifeTick(s: Inside, dt: number) {
    const life = s.life!, g = this.game;
    if (s.map.keep) this.keepTick(s, dt);
    stepFolk(s.map, life.folk, dt, s.mates?.length ? [s, ...s.mates] : [s], life.ctx.tier);
    // Towns are big now: a companion far from the gate sets off in time to be there when the visit ends.
    if (s.map.tier && s.mates?.length && !s.regroup) s.mates.forEach((mt, j) => {
      if (!(this.calledHome & (1 << j)) && s.time + homeSecs(s.map, mt) >= s.visitMax) { this.calledHome |= 1 << j; callHome(s.map, s.mates!, j); }
    });
    // A long stay: the companions find new things to do as it goes on (their lucky finds stay one set a visit).
    if (s.stay && !s.stay.night && !s.regroup && s.mates?.length && s.time >= s.stay.mix) {
      s.stay.mix = s.time + STAY_MIX;
      const next = planVisit(s.map, 'town', hash(g.seed, hashId(s.plan.id), Math.floor(Date.now() / 60_000)), g.heroes.map(h => archeOf(JOBS[h.job] ?? JOBS[0])), 0, i => this.isExplored(i));
      s.mates.forEach((mt, j) => {
        if (this.calledHome & (1 << j) || !next[j]) return;
        mt.acts = next[j].acts.map(a => ({ ...a, find: undefined })); mt.k = -1; mt.t = 0; mt.state = 'pause'; mt.route = [];
      });
    }
    // A town scene (townScene): the next bubble when the last has been read; the gift a second into the last one.
    // Walked away (a tap, Leave): the rest goes unsaid, and what was earned is still paid.
    const sc = life.scene;
    if (sc) {
      const cut = s.wait <= 0, last = sc.beats.length - 1;
      if (!cut && (sc.t -= dt) <= 0 && sc.k < last) {
        const b = sc.beats[++sc.k];
        sc.t = b.t;
        s.bubble = { at: b.at, lines: wrap(b.text, 27, 5), t: b.t };
        if (b.who) this.heard(b.who.name, b.who.role, [b.text]);
        if (sc.k) this.signals.sound('blip');
      }
      if (sc.pay && (cut || (sc.k === last && sc.t <= sc.beats[last].t - 1))) { const pay = sc.pay; sc.pay = null; pay(); }
      if (cut || (sc.k === last && sc.t <= 0)) life.scene = null;
    }
    // NPC emotes: someone hums, someone gasps, every couple of seconds.
    if (life.emote && (life.emote.t -= dt) <= 0) life.emote = null;
    if ((life.emoteT -= dt) <= 0 && s.map.npcs.length) {
      life.emoteT = 1.8 + (hash(g.seed, this.spawnCount, Math.floor(s.time * 10)) % 25) / 10;
      const i = hash(g.seed, Math.floor(s.time * 7), 5) % s.map.npcs.length;
      if (!s.bubble || s.bubble.at.x !== s.map.npcs[i].at.x || s.bubble.at.y !== s.map.npcs[i].at.y) life.emote = { i, e: ['♪', '!', '…', '♥', '?'][hash(g.seed, i, Math.floor(s.time)) % 5], t: 1.6 };
    }
    // The crier: news every quarter minute, when nobody else is talking.
    const crier = life.folk.find(f => f.kind === 'crier');
    if (crier && (life.crierT -= dt) <= 0 && !s.bubble && !life.play && !this.battle && !s.regroup) {
      life.crierT = 18;
      const news = crierNews(life.ctx);
      const line = news[life.crierK++ % news.length];
      s.bubble = { at: crier.cell, lines: wrap(line, 27, 5), t: 3.2 };
      crier.emote = '!'; crier.emoteT = 0.8;
      this.signals.sound('blip');
    }
    if (life.secrets.length) this.secretTick(s);
    const pl = life.play;
    if (pl) {
      const a = life.acts[pl.k];
      // Walked away mid-show (a tap, Leave): no prize.
      if (s.wait <= 0 && pl.t < a.dur) { life.play = null; return; }
      pl.t += dt;
      const beat = Math.floor(pl.t / (a.kind === 'dummy' ? 0.8 : a.kind === 'wrestle' ? 1.2 : 99));
      if (beat > pl.beat && pl.t < a.dur) { pl.beat = beat; this.signals.sound(a.kind === 'dummy' ? 'thunk' : 'block'); }
      if (pl.t >= a.dur && !pl.paid) this.activityDone(s, pl.k, pl.res);
      if (pl.t >= a.dur + 2.4) life.play = null;
    }
  }

  /** A stash someone walks past (within a tile): found once, ever; a small find out of today's town budget. */
  private secretTick(s: Inside) {
    const life = s.life!, g = this.game, rec = this.townRec();
    const heroes = [{ i: 0, x: s.x, y: s.y }, ...(s.mates ?? []).map(mt => ({ i: mt.i, x: mt.x, y: mt.y }))];
    life.secrets.forEach((c, k) => {
      if ((rec.s ?? 0) & (1 << k)) return;
      const who = heroes.find(h => Math.abs(h.x - c.x) < 1.05 && Math.abs(h.y - c.y) < 1.05);
      if (!who || !takeDaily(g.world!, DAY())) return;
      rec.s = (rec.s ?? 0) | (1 << k);
      const name = heroNames[who.i] ?? 'The party';
      this.signals.sound('chest');
      if (hash(g.seed, hashId(s.plan.id), 77 + k) % 4 === 0) {
        this.dropLoot(Math.max(1, lootTier(encounterLevel(this.placeLevel, partyPower(g)), hash(g.seed, hashId(s.plan.id), 91 + k))), `${name} found a secret stash`, null, undefined, true);
      } else {
        const gold = liveGold(g, chestGold(g, 0.6));
        earnGold(g, gold, 'explore');
        this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0, x: 0, y: 0 });
      }
      s.note = { text: `${name} found a secret stash!`, t: 3.5 };
      this.signals.save();
    });
  }

  /** Arrived at an activity: the show starts (the party waits until it ends). */
  private activityStart(k: number) {
    const s = this.inside!, life = s.life, g = this.game;
    const a = life?.acts[k];
    if (!life || !a) { s.wait = 0.1; return; }
    const rec = this.townRec(), day = DAY();
    const tries = rec.a?.[a.kind] === day ? 1 + hash(g.seed, Math.floor(s.time), 3) % 9 : 0;
    life.play = { k, t: 0, res: playActivity(a.kind, g.seed, s.plan.id, day, partyLevel(g), tries), paid: false, beat: 0 };
    s.wait = a.dur + 2.4;
    s.note = { text: a.name, t: a.dur };
    if (a.kind === 'wish') this.signals.sound('coin');
    if (a.kind === 'fish') this.signals.sound('wave');
  }

  /** The show is over: the line, and the prize (once a day per activity here, out of today's town budget). */
  private activityDone(s: Inside, k: number, res: ActivityResult) {
    const life = s.life!, g = this.game, w = g.world!, a = life.acts[k], rec = this.townRec(), day = DAY();
    life.play!.paid = true;
    s.bubble = { at: a.kind === 'wrestle' || a.kind === 'fortune' ? a.prop : a.at, lines: wrap(res.line, 27, 5), t: 2.4 };
    const fresh = rec.a?.[a.kind] !== day;
    if (!fresh || !takeDaily(w, day)) { s.note = { text: fresh ? 'Just for fun (enough prizes today)' : 'Just for fun', t: 2.4 }; this.signals.sound(res.win ? 'xp' : 'select'); return; }
    (rec.a ??= {})[a.kind] = day;
    const parts: string[] = [];
    if (res.gold > 0) {
      const gold = liveGold(g, chestGold(g, res.gold));
      earnGold(g, gold, 'activity');
      this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0, x: 0, y: 0 });
      parts.push(`+${format(gold)} G`);
    }
    if (res.xpMin > 0) {
      const xp = xpMinutesHere(g, res.xpMin);   // daily town games: fade in outgrown lands
      if (xp > 0) { earnXp(g, xp, 'activity'); this.rewardFloats.push({ text: xpFloatText(g, xp, format), color: '#9ff0c8', age: 0.15, x: 0, y: 9 }); parts.push(`+${format(xp)} XP`); }
    }
    if (res.item) this.dropLoot(Math.max(1, lootTier(encounterLevel(this.placeLevel, partyPower(g)), hash(g.seed, hashId(s.plan.id), day + k))), `${ACTIVITY_PRIZE[a.kind]} in ${s.plan.name}`, null, undefined, true);
    if (res.win) this.gainRep(REP_GAIN.activity, 'activity');
    this.signals.sound(res.win ? 'victory' : 'coin');
    s.note = { text: `${res.win ? 'Won!' : 'Nice try!'} ${parts.join(' ')}`.trim(), t: 3 };
    this.signals.save();
  }

  /** The rare merchant: one ware, the weakest row a tier up (two at Honored), at a traveller's premium less the town's discount. */
  private rareOffer() {
    const s = this.inside!, g = this.game, life = s.life, rec = this.townRec();
    if (!life?.rare) { s.wait = 0.1; return; }
    let slot = 0;
    g.gear.forEach((r, i) => { if (r.tier < g.gear[slot].tier) slot = i; });
    const row = g.gear[slot], tier = Math.min(MAX_TIER, row.tier + 1 + (repTier(rec.rep) >= 3 ? 1 : 0));
    s.bubble = { at: life.rare.prop, lines: wrap(`${life.rare.name}: “Wares from beyond the map! Today only!”`, 27, 5), t: 3 };
    this.signals.sound('upgrade');
    if (tier <= row.tier) { s.wait = 3; return; }
    const price = Math.max(1, Math.ceil(tierCost(slot, row, tier) * 1.3 * (1 - repDiscount(repTier(rec.rep)))));
    s.offer = { slot, tier, price, label: `Buy ${heroNames[Math.floor(slot / 3)] ?? 'Hero'}'s T${tier} ${slots[slot % 3]} · ${format(price)} G`, bit: 0, rare: true };
    s.wait = 6;
  }

  /** The audience: a title when reputation earns one, the royal errand (given, or rewarded), else the court's word. */
  private audience(n: { name: string; at: Cell }, fallback: string) {
    const s = this.inside!, g = this.game, rec = this.townRec(), day = DAY(), tier = repTier(rec.rep);
    const title = castleTitle(tier, s.plan.name);
    const say = (line: string, t = 3.4) => { s.bubble = { at: n.at, lines: wrap(line, 27, 5), t }; s.wait = t; this.heard(n.name, 'ruler', [line]); };
    if (title && tier > (rec.tt ?? 0)) {
      rec.tt = tier;
      this.signals.sound('levelup');
      this.signals.toast({ title: `${n.name} names you ${title}!`, detail: `Reputation at ${s.plan.name}: ${REP_NAMES[tier]}. ${tier >= 2 ? 'The royal chest in the treasury is open to you.' : 'Finish quests here to rise further.'}`, tone: 'level' });
      say(`Kneel... and rise, ${title}!`);
    } else if (rec.er && this.explorer.known(rec.er)) {
      const q = placeById(g.seed, rec.er);
      rec.er = undefined;
      const gold = liveGold(g, chestGold(g, 1.5)), xp = xpMinutesHere(g, XP_MINUTES.wander * 5);
      earnGold(g, gold, 'quest'); if (xp > 0) earnXp(g, xp, 'quest');
      this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0, x: 0, y: 0 });
      this.gainRep(REP_GAIN.errand, 'errand');
      this.signals.sound('victory');
      this.signals.toast({ title: 'Royal errand done!', detail: `You looked into ${q?.name ?? 'the place'} for the crown: +${format(gold)} gold${xp > 0 ? `, +${format(xp)} XP` : ''}.`, tone: 'region' });
      say(`So ${q?.name ?? 'it'} is real! The crown is in your debt.`);
    } else if (!rec.er && rec.ed !== day) {
      const [q] = this.revealRumours(s.poi.p, 1, n.name);
      if (!q) { say(fallback); return; }
      rec.er = q.id; rec.ed = day;
      this.signals.sound('region');
      this.signals.toast({ title: `Royal errand: ${q.name}`, detail: `${n.name}: “${this.rumourText(q, s.poi.p)}” Go and see, then report back. On your Map now.`, tone: 'region' });
      say(`Go to ${q.name} for me, and come back with word of it.`);
    } else {
      const friendly = tier >= 3 ? `My ${castleTitle(tier, s.plan.name)}! ` : tier >= 1 ? 'Welcome back. ' : '';
      say(friendly + (rec.er ? `Have you seen ${placeById(g.seed, rec.er)?.name ?? 'it'} yet? ` : '') + fallback);
    }
  }

  /** The treasury: the royal chest opens for Friends of the Crown (reputation tier 2), once every three days. */
  private royalChest() {
    const s = this.inside!, g = this.game, rec = this.townRec(), day = DAY(), tier = repTier(rec.rep), at = s.map.royal ?? s.cell;
    const say = (line: string) => { s.bubble = { at, lines: wrap(line, 27, 5), t: 2.8 }; s.wait = 2.8; };
    if (tier < 2) { say(`The royal chest is locked. It opens for Friends of the Crown (you are: ${REP_NAMES[tier]}).`); return; }
    if (rec.rc !== undefined && day - rec.rc < 3) { say('The royal chest is empty for now. The treasurer refills it every few days.'); return; }
    rec.rc = day;
    this.signals.sound('chest');
    const gold = liveGold(g, chestGold(g, 1 + 0.25 * tier));
    earnGold(g, gold, 'castle');
    this.rewardFloats.push({ text: `+${format(gold)} G`, color: '#ffd76a', age: 0, x: 0, y: 0 });
    if (hash(g.seed, hashId(s.plan.id), day) % 5 < 2) this.dropLoot(Math.max(1, lootTier(encounterLevel(this.placeLevel, partyPower(g)), hash(g.seed, hashId(s.plan.id), day + 1))), `The royal chest of ${s.plan.name}`, null, undefined, true);
    say('The royal chest swings open. "For the crown’s friends," says the treasurer.');
    this.signals.save();
  }

  private townLightCache: { map: unknown; lights: TownLight[] } | null = null;
  /** The town's night lights (streetlamps, windows, door lamps, board lantern), computed once per map. */
  private townLightsFor(map: Inside['map']): TownLight[] {
    if (this.townLightCache?.map !== map) this.townLightCache = { map, lights: townLights(map) };
    return this.townLightCache.lights;
  }

  private drawInside() {
    const ctx = this.ctx, s = this.inside!, g = this.game, m = s.map, th = s.skin ? skinTheme(s.skin) : THEMES[s.plan.theme];
    box(ctx, '#07060c', 0, 0, W, H);
    // A closer camera that follows the party around the map, clamped to its edges (towns and castles:
    // the leader; dungeons: the middle of the squad). Same tile size on screen as the overworld.
    const near = true;
    const Z = IN_ZOOM;
    const sq = s.squad, bt = this.battle;
    // Dungeon fights stage seamlessly (design §3.3): the view eases in on the party as foes close.
    const dt = clamp(this.clock - this.drawClock, 0, 0.1);
    this.drawClock = this.clock;
    if (sq) {
      this.stageT = clamp(this.stageT + (bt ? dt / STAGE_IN : -dt / STAGE_OUT), 0, 1);
      this.stageK = this.stageT * this.stageT * (3 - 2 * this.stageT);
      this.victoryT = Math.max(0, this.victoryT - dt);
      setVictory(this.victoryT > 0);
    }
    let ox: number, oy: number;
    if (near) {
      const vw = W / Z, mw = m.w * TILE, mh = m.h * TILE, band = IN_VIEW_BOTTOM - IN_VIEW_TOP;
      ox = mw <= vw ? (vw - mw) / 2 : clamp(vw / 2 - (s.camX + 0.5) * TILE, vw - mw, 0);
      oy = mh <= band ? IN_VIEW_TOP + (band - mh) / 2 : clamp(IN_VIEW_TOP + band * 0.62 - (s.camY + 0.5) * TILE, IN_VIEW_BOTTOM - mh, s.hall ? IN_VIEW_BOTTOM : IN_VIEW_TOP);   // (a landmark's innermost room is at the top: scrolled down, clear of the HUD, with room for a bubble over the speaker)
      ox = Math.round(ox); oy = Math.round(oy);
    } else {
      ox = Math.round(90 - (s.x + 0.5) * TILE); oy = Math.round(212 - (s.y + 0.5) * TILE);
    }
    s.cam = { ox, oy };
    ctx.save();
    if (sq) {
      // Zoom about the party (fixed when the fight begins, so the foes' and heroes' start spots hold).
      const zk = 1 + (STAGE_CLOSER - 1) * this.stageK;
      if (!bt && this.stageK === 0) {
        const cx = sq.w.reduce((a, h) => a + h.x, 0) / 4, cy = sq.w.reduce((a, h) => a + h.y, 0) / 4;
        s.view.px = (ox + (cx + 0.5) * TILE) * Z; s.view.py = (oy + (cy + 0.5) * TILE) * Z;
      }
      s.view.ox = ox; s.view.oy = oy; s.view.z = Z; s.view.zk = zk;
      ctx.translate(s.view.px, s.view.py); ctx.scale(zk, zk); ctx.translate(-s.view.px, -s.view.py);
    }
    ctx.scale(Z, Z);
    ctx.drawImage(s.art, ox, oy);
    // Streetlamp posts along the town streets (town-night.ts), under everyone walking by.
    if (s.plan.kind === 'town') {
      this.updateSky(0, 0);
      ctx.save(); ctx.translate(ox, oy);   // town pixels, scrolled with the map art (posts swam with the camera)
      drawTownLampPosts(ctx, this.townLightsFor(s.map), townLightLevel(this.light));
      ctx.restore();
    }
    const x0 = Math.floor(-ox / TILE) - 2, y0 = Math.floor(-oy / TILE) - 2;
    drawLive(ctx, m, s.plan.theme, ox, oy, this.clock, x0, y0, x0 + Math.ceil(W / Z / TILE) + 2, y0 + Math.ceil(H / Z / TILE) + 2, s.skin);
    const life = s.life;
    // Castle torches flicker on the walls (town-life.ts decor).
    if (life) for (const d of life.decor) if (d.kind === 'torch' && d.at.x >= x0 && d.at.y >= y0 && d.at.x <= x0 + W / Z / TILE + 4 && d.at.y <= y0 + H / Z / TILE + 4) drawTorchGlow(ctx, ox + d.at.x * TILE, oy + d.at.y * TILE, this.clock, d.at.x * 7 + d.at.y);
    const prog = this.progress(), oneFloor = s.plan.kind === 'town' || s.plan.kind === 'castle', bits = prog.c[s.floor] ?? 0;
    const objs: { y: number; draw: () => void }[] = [];
    const at = (cx: number, cy: number, k: number, fn: () => void) => objs.push({ y: cy, draw: () => {
      ctx.save();
      ctx.translate(ox + Math.round((cx + 0.5) * TILE), oy + Math.round((cy + 1) * TILE) - 1 - this.liftAt(cx, cy));
      ctx.scale(k, k);
      fn();
      ctx.restore();
    } });
    const heroK = near ? 0.67 : 0.55, npcK = near ? 0.6 : 0.5;
    const opening = this.hallChest();   // drawn by its reveal (drawOpening)
    m.chests.forEach((c, i) => { if (c !== opening && c.x >= x0 - 1 && c.y >= y0 - 1 && c.x <= x0 + W / Z / TILE + 3 && c.y <= y0 + H / Z / TILE + 4) at(c.x, c.y, near ? 0.5 : 0.45, () => chest(ctx, s.hall ? s.hall.done : oneFloor ? chestTaken(prog, i) : !!(bits & 1 << i), 1 + s.floor, true)); });
    const qv = s.quest;
    const ring = m.sparring?.[0];
    // GB-135: townsfolk face the camera, and turn to the party when it comes over (or is talking to them).
    const vx1 = x0 + Math.ceil(W / Z / TILE) + 4, vy1 = y0 + Math.ceil(H / Z / TILE) + 4;
    const onView = (c: Cell) => c.x >= x0 - 1 && c.y >= y0 - 1 && c.x <= vx1 && c.y <= vy1 + 2;
    m.npcs.forEach((n, ni) => {
      // Big castles and the bigger towns hold dozens of people: only those in view are drawn.
      if ((m.keep || m.tier) && !onView(n.at)) return;
      const talking = s.bubble && s.bubble.at.x === n.at.x && s.bubble.at.y === n.at.y;
      const face: Facing = talking || Math.hypot(s.x - n.at.x, s.y - n.at.y) < NPC_TURN ? cardinalToward(n.at.x, n.at.y, s.x, s.y, 'down') : 'down';
      at(n.at.x, n.at.y, npcK, () => {
        if (n.act === 'spar' && !this.battle) {
          // Knights sparring: lunge and parry, facing each other, blades out.
          const side = ring && n.at.x <= ring.x ? 1 : -1, lunge = sparLunge(this.clock, side);
          ctx.save(); ctx.translate(lunge, 0);
          drawTownsperson(ctx, npcLook(n, ni), side < 0 ? 'left' : 'right', null, this.clock, ni);
          if (side < 0) ctx.scale(-1, 1);
          box(ctx, ink, 6, -16, 9, 3); box(ctx, '#c8d0dc', 7, -15, 8, 1); box(ctx, '#c8a050', 5, -17, 2, 5);
          ctx.restore();
          return;
        }
        if (n.act === 'feast') ctx.translate(0, -Math.max(0, Math.round(Math.sin(this.clock * 5 + ni * 1.7) * 1.2)));
        drawTownsperson(ctx, npcLook(n, ni), face, null, this.clock, n.name.length + n.at.x);
        // Quest visit: a bobbing gold "!" over the contact; a small speech mark over the others not yet met.
        if (qv && !this.battle && qv.order.includes(ni) && !qv.talked.includes(ni) && !(qv.done && ni === qv.contact)) {
          const bob = Math.round(Math.sin(this.clock * 4 + ni) * 1.5), y0 = -40 + bob;
          if (ni === qv.contact && !qv.done) { box(ctx, ink, -3, y0, 7, 13); box(ctx, '#ffe066', -2, y0 + 1, 5, 7); box(ctx, '#ffe066', -2, y0 + 9, 5, 3); }
          else { box(ctx, ink, -5, y0 + 4, 11, 8); box(ctx, '#fbf8ef', -4, y0 + 5, 9, 6); box(ctx, '#2a2438', -2, y0 + 8, 1, 1); box(ctx, '#2a2438', 0, y0 + 8, 1, 1); box(ctx, '#2a2438', 2, y0 + 8, 1, 1); }
        }
      });
    });
    if (m.miniBoss && !this.captainDown() && !this.battle) { const c = m.miniBoss, look = this.bossLook('mini'); at(c.x, c.y, 0.38, () => foe(ctx, look, this.clock, false)); }
    if (m.boss && !this.bossDown() && !this.battle) { const c = m.boss, look = this.bossLook('boss'); at(c.x, c.y, m.sights ? 0.6 : 0.3, () => foe(ctx, look, this.clock, false)); }
    if (m.hall && !this.battle) {
      // A lamp lit in every room looked round, and a bobbing "!" over what claims the place.
      m.hall.rooms.forEach((o, i) => { const c = o.lamp; if (c && (s.hall!.done || (prog.hr ?? 0) & (1 << i))) objs.push({ y: c.y + 0.1, draw: () => drawLamp(ctx, ox + c.x * TILE, oy + c.y * TILE, this.clock) }); });
      const c = m.hall.aim;
      if (c && !s.hall!.done && !s.bubble) objs.push({ y: m.h, draw: () => {
        const px = ox + c.x * TILE + 4, py = oy + c.y * TILE - (s.plan.hall!.aim === 'talk' ? 24 : 17) + Math.round(Math.sin(this.clock * 4) * 1.2);
        box(ctx, ink, px, py, 5, 9); box(ctx, '#ffe066', px + 1, py + 1, 3, 4); box(ctx, '#ffe066', px + 1, py + 6, 3, 2);
      } });
    }
    if (m.hidden && prog.h !== DAY()) {
      const c = m.hidden, tw = Math.floor(this.clock * 4) % 4;
      objs.push({ y: c.y - 0.5, draw: () => {
        const px = ox + c.x * TILE + 6, py = oy + c.y * TILE + 6;
        box(ctx, '#fff6c2', px - (tw === 0 ? 3 : 1), py, tw === 0 ? 6 : 2, 1);
        box(ctx, '#fff6c2', px, py - (tw === 2 ? 3 : 1), 1, tw === 2 ? 6 : 2);
      } });
    }
    if (life) {
      // Activity props (and the show), the rare merchant's stall, townsfolk, and glints of stashes a hero is near.
      life.acts.forEach((a, k) => objs.push({ y: a.prop.y + 0.45, draw: () => drawActivity(ctx, a, ox, oy, TILE, this.clock, life.play?.k === k ? { t: life.play.t, dur: a.dur, res: life.play.res } : null) }));
      if (life.rare) { const r = life.rare; objs.push({ y: r.prop.y + 0.45, draw: () => drawRareStall(ctx, ox + r.prop.x * TILE, oy + r.prop.y * TILE, TILE, this.clock) }); }
      life.folk.forEach((p, li) => { const f = this.townFace.update(`life${li}`, p.x, p.y); if (onView(p.cell) && !this.underRoof(p.x, p.y)) at(p.x, p.y, npcK, () => (p as CourtFolk).look ? drawCourtFolk(ctx, p, this.clock, p.path.length > 0, f) : drawFolk(ctx, p, this.clock, p.path.length > 0, f)); });
      // A town scene's effect (steam over the baths, notes at the bandstand, a ghost at the grave...).
      const sc = life.scene;
      if (sc?.fx && sc.k >= 0) objs.push({ y: sc.fxAt.y + 0.6, draw: () => drawFx(ctx, sc.fx!, ox + (sc.fxAt.x + 0.5) * TILE, oy + sc.fxAt.y * TILE, this.clock) });
      // Big castles: the crypt's dead rise in front of their coffins, take their blows, and crumble.
      const cr = life.crypt;
      if (cr) for (const fo of cr.foes) {
        const since = cr.t - fo.fall;
        if (since > 0.8) continue;
        const rise = Math.min(1, cr.t / 0.7);
        at(fo.at.x, fo.at.y, 0.34, () => {
          ctx.save();
          if (since > 0) ctx.globalAlpha = Math.max(0, 1 - since / 0.8);
          ctx.translate(0, Math.round((1 - rise) * 14 + (since > 0 ? since * 10 : 0)));
          foe(ctx, fo.look, this.clock, cr.t - fo.hit < 0.15);
          ctx.restore();
        });
        if (cr.t - fo.hit < 0.25 && since < 0) {
          const k = (cr.t - fo.hit) / 0.25;
          objs.push({ y: fo.at.y + 0.6, draw: () => {
            const px = ox + (fo.at.x + 0.5) * TILE, py = oy + fo.at.y * TILE;
            box(ctx, '#ffffff', Math.round(px - 6 + k * 12), Math.round(py - 4 + k * 6), 3, 1);
            box(ctx, '#ffe066', Math.round(px - 5 + k * 12), Math.round(py - 3 + k * 6), 2, 1);
          } });
        }
      }
      const rec = cleanRec(prog);
      life.secrets.forEach((c, k) => {
        if ((rec.s ?? 0) & (1 << k)) return;
        const near = Math.min(Math.hypot(s.x - c.x, s.y - c.y), ...(s.mates ?? []).map(mt => Math.hypot(mt.x - c.x, mt.y - c.y)));
        if (near < 4.5) objs.push({ y: c.y - 0.5, draw: () => drawGlint(ctx, ox + c.x * TILE + 6, oy + c.y * TILE + 5, this.clock, near) });
      });
    }
    // Roofs: drawn in depth order with everyone else; the one the leader is under lifts away.
    for (const t of s.towers ?? []) objs.push({ y: t.sort, draw: () => ctx.drawImage(t.c, ox + t.x, oy + t.y) });
    for (const r of s.roofs ?? []) {
      const b = r.b;
      if (b.x * TILE + ox > W / Z + 2 || (b.x + b.w) * TILE + ox < -2 || (b.y + b.h) * TILE + oy < -2 || b.y * TILE - 20 + oy > H / Z) continue;
      const inside = b.enter && s.x > b.x - 0.5 && s.x < b.x + b.w - 0.5 && s.y > b.y - 0.5 && s.y < b.y + b.h - 0.5;
      if (inside) continue;
      objs.push({ y: b.y + b.h - 1 + 0.5, draw: () => ctx.drawImage(r.c, ox + r.x, oy + r.y) });
    }
    const lead = { x: s.x, y: s.y };
    const trailParty = s.trail?.party();
    // A fight (t373u): the stage draws the battle party; the little map party is hidden until it ends.
    if (this.battle) { /* nothing: drawBattleStage draws the heroes */ }
    else if (s.mates) {
      // Towns and castles: the leader does the stops; the others are off on their own (design §2.11).
      const moved = this.townFace.update('lead', lead.x, lead.y), lf: Facing = s.reading ? 'up' : moved;
      at(lead.x, lead.y, heroK, () => {
        box(ctx, '#00000038', -6, -1, 12, 3);
        walker(ctx, g.heroes[0].job, lf, this.moving ? this.clock : null, { ...heroKit(g, 0), dress: heroDress(g, 0), clock: this.clock });
      });
      for (const mt of s.mates) this.drawMate(at, mt, heroK);
    } else if (sq) this.drawSquad(sq, objs, Z);
    else for (let i = 3; i >= 0; i--) {
      const c = trailParty?.[i] ?? lead;
      const f = this.townFace.update(`trail${i}`, c.x, c.y);
      at(c.x, c.y + i * 0.001, heroK, () => {
        box(ctx, '#00000038', -6, -1, 12, 3);
        walker(ctx, g.heroes[i].job, f, this.moving ? this.clock + i / 11 : null, { ...heroKit(g, i), dress: heroDress(g, i), clock: this.clock + i * 0.4 });
      });
    }
    if (this.resting) at(s.x + 1, s.y, 0.5, () => camp(ctx));
    const gpu = lighting();
    if (gpu && !bt) {
      const actors: Actor[] = [], tile = TILE*Z;
      const screen = (x:number,y:number) => ({ x:(ox+(x+.5)*TILE)*Z, y:(oy+(y+1)*TILE)*Z });
      for (let y=Math.max(0,y0);y<Math.min(m.h,vy1);y++) for (let x=Math.max(0,x0);x<Math.min(m.w,vx1);x++) {
        const t = m.tiles[y*m.w+x];
        if (t !== T.Wall && t !== T.BWall && t !== T.Pillar && t !== T.Tree && t !== T.Hedge) continue;
        actors.push({ ...screen(x,y-.5), k:tile, rig:{ body:t===T.Tree ? 'tree':'box', width:1, height:t===T.Hedge ? .5 : 1.2 } });
      }
      const heroes = sq?.w ?? (s.mates ? [lead,...s.mates] : trailParty ?? [lead]);
      heroes.forEach((a,i) => { if (a) actors.push({ ...screen(a.x,a.y), k:heroK*Z, party:true,
        rig:{ body:'hero', job:g.heroes[i].job, height:34, stride:this.moving ? Math.sin(this.clock*12+i) : 0 } }); });
      for (const n of m.npcs) if (onView(n.at)) actors.push({ ...screen(n.at.x,n.at.y), k:npcK*Z, rig:{body:'hero',height:32} });
      const light: ShadowLight = s.plan.kind==='town' && this.light.day>.4
        ? castingLight(this.sun.elev,this.sun.az,0,this.weather.cloud,0) ?? {kind:'sun',a:.23,ul:.6,ud:.8,len:.6}
        : {kind:'lamp',a:.45,ul:0,ud:0,len:0};
      ctx.save(); ctx.scale(1/Z,1/Z);
      const lamp = screen(lead.x,lead.y);
      let nearest = 78;
      const consider = (x:number,y:number) => {
        const d = Math.hypot(x-90,y-200);
        if (d<nearest) { nearest=d; lamp.x=x; lamp.y=y; }
      };
      if (s.plan.kind==='town') for (const l of this.townLightsFor(m)) {
        if (l.kind==='street') consider((ox+l.x)*Z,(oy+l.y)*Z);
      }
      else if (life) for (const t of life.decor) if (t.kind==='torch') {
        const at = screen(t.at.x,t.at.y);
        consider(at.x,at.y);
      }
      try { gpu.draw(ctx,{ actors,light,clock:this.clock,quality:Math.min(3, this.perf.lvl),lamps:[{ x:(lamp.x-90)/18, y:LAMP_H, z:(lamp.y-160)/18 }] }); }
      catch (err) { fallback(err); }
      ctx.restore();
    }
    objs.sort((a, c) => a.y - c.y).forEach(o => o.draw());
    if (life && !this.battle) {
      // Chimney smoke over the houses, sparks in the sparring ring, and the little emotes over NPCs and folk.
      for (const r of s.roofs ?? []) if (r.b.kind === 'house') drawSmoke(ctx, ox + r.x + r.c.width - 7, oy + r.y + 13, this.clock, (r.b.x * 0.37 + r.b.y * 0.11) % 1);
      if (ring) drawSpark(ctx, ox + (ring.x + 1) * TILE, oy + ring.y * TILE - 2, this.clock);
      const em = life.emote, en = em ? m.npcs[em.i] : null;
      if (em && en && !this.underRoof(en.at.x, en.at.y)) drawEmote(ctx, ox + (en.at.x + 0.5) * TILE, oy + (en.at.y + 1) * TILE - 26, em.e);
      if (life.keep?.fx.length) drawKeepFx(ctx, life.keep.fx, ox, oy, TILE, this.clock);
      for (const p of life.folk) if (p.emote && !this.underRoof(p.x, p.y)) drawEmote(ctx, ox + (p.x + 0.5) * TILE, oy + (p.y + 1) * TILE - (p.kind === 'kid' || p.kind === 'runner' ? 18 : p.kind === 'dog' || p.kind === 'cat' || p.kind === 'chicken' || p.kind === 'pigeon' || p.kind === 'goose' ? 12 : 28), p.emote);
    }
    if (s.mates && !this.battle) for (const mt of s.mates) if (mt.emote) {
      // Emote bubble over the companion's head (hidden while they are indoors under a roof).
      if (this.underRoof(mt.x, mt.y)) continue;
      const ex = ox + Math.round((mt.x + 0.5) * TILE), ey = oy + Math.round((mt.y + 1) * TILE) - 26 - this.liftAt(mt.x, mt.y) + (mt.pose === 'sit' ? 3 : 0);
      ctx.font = `bold 7px ${PIXEL_FONT}`;
      const tw = Math.max(5, Math.ceil(ctx.measureText(mt.emote).width)), bw = tw + 5;
      const bx = Math.round(ex - bw / 2), by = ey - 9 + Math.round(Math.sin(this.clock * 3 + mt.i) * 0.8);
      box(ctx, ink, bx - 1, by - 1, bw + 2, 10);
      box(ctx, '#fbf8ef', bx, by, bw, 8);
      box(ctx, ink, ex - 1, by + 9, 2, 1);
      ctx.textAlign = 'center';
      ctx.fillStyle = mt.emote === '!' ? '#c8402c' : mt.emote === '♪' ? '#3c6cb8' : '#2a2438';
      ctx.fillText(mt.emote, ex, by + 7);
    }
    ctx.restore();
    // Big castles: the view from a tower top, a panorama across the top of the screen.
    if (life?.view && !this.battle) this.drawTowerView(life.view, s);
    // Weather and night over the open-air town map (t389u); other interiors are under a roof.
    this.updateSky(dt, 0);
    if (s.plan.kind === 'town') {
      this.drawPrecip(dt);
      // The night tint, lifted by the streetlamps, windows, door lamps and board lantern: they light the
      // town back up in its own colours (Todd 2026-12-13, 2026-12-23).
      this.lightMap ??= Object.assign(document.createElement('canvas'), { width: W, height: H });
      const lights = this.townLightsFor(m), blds = m.buildings ?? [];
      drawTownNight(ctx, this.lightMap, W, H, s.glow ? tintMul(s.glow, this.skyTint) : this.skyTint, lights, this.light, this.clock, (x, y) => ({ x: (ox + x) * Z, y: (oy + y) * Z }), Z, l => {
        if (l.b === undefined) return true;
        const b = blds[l.b];
        return !(b.enter && s.x > b.x - 0.5 && s.x < b.x + b.w - 0.5 && s.y > b.y - 0.5 && s.y < b.y + b.h - 0.5);
      });
      drawFlash(ctx, W, H, this.weather.flash);
    }

    // Battle: the map dims and the fight plays out in front of it.
    const b = this.battle;
    if (b) this.drawBattleStage(b, th.floor2, th.wall);
    this.drawHp();
    this.drawOpening();

    const text = (str: string, x: number, y: number, color: string, size = 9) => {
      ctx.font = `bold ${size}px ${PIXEL_FONT}`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = ink;
      ctx.strokeText(str, x, y);
      ctx.fillStyle = color;
      ctx.fillText(str, x, y);
    };
    if (!b && !s.fade) {
      this.drawBar();
      if (s.bubble) {
        // Pixel speech bubble above the speaker (screen space), kept on screen.
        const bl = s.bubble, lines = bl.lines;
        ctx.font = `bold 7px ${PIXEL_FONT}`;
        const bw = Math.min(W - 8, Math.max(...lines.map(l => Math.ceil(ctx.measureText(l).width))) + 8), bh = lines.length * 8 + 6;
        const ax = Math.round((ox + (bl.at.x + 0.5) * TILE) * Z), ay = Math.round((oy + bl.at.y * TILE - (s.hall && s.plan.hall!.aim === 'map' ? 2 : 12)) * Z);
        // Clear of the HUD and quest line at the top: a speaker high on screen (a ruler on the throne) talks from below.
        const above = ay - bh - 4 >= BUBBLE_TOP;
        const feet = Math.round((oy + (bl.at.y + 1) * TILE + 3) * Z);
        const bx = clamp(ax - Math.round(bw / 2), 4, W - 4 - bw), by = clamp(above ? ay - bh - 4 : feet + 4, BUBBLE_TOP, BAR.y - bh - 8);
        this.said = bl; this.saidRect = { x: bx - 1, y: by - 1, w: bw + 2, h: bh + 2 }; this.saidAt = performance.now(); this.saidIn = this.inside;
        box(ctx, ink, bx - 1, by - 1, bw + 2, bh + 2);
        box(ctx, '#fbf8ef', bx, by, bw, bh);
        const tx = clamp(ax, bx + 6, bx + bw - 6);
        if (above) for (let k = 0; k < 5; k++) { box(ctx, ink, tx - 5 + k, by + bh + k, 10 - k * 2, 1); if (k < 4) box(ctx, '#fbf8ef', tx - 4 + k, by + bh + k, 8 - k * 2, 1); }
        else { box(ctx, ink, tx - 2, by - 2, 4, 1); box(ctx, ink, tx - 1, by - 4, 2, 2); box(ctx, '#fbf8ef', tx - 1, by - 2, 2, 2); }
        ctx.textAlign = 'left';
        ctx.fillStyle = '#2a2438';
        lines.forEach((l, k) => ctx.fillText(l, bx + 4, by + 9 + k * 8));
      }
      // At the boss door the HUD's red pill (main.ts #encounter, world.status) says "Tap to face <boss>":
      // no second, full-width band across the view (Todd 2026-12-13: it was shown twice).
      if (s.offer && !s.atBoss) {
        const O = OFFER_BTN, afford = g.gold >= s.offer.price;
        box(ctx, ink, O.x, O.y, O.w, O.h);
        box(ctx, afford ? '#3c6a3c' : '#4a3c3c', O.x + 1, O.y + 1, O.w - 2, O.h - 2);
        box(ctx, '#ffffff30', O.x + 1, O.y + 1, Math.round((O.w - 2) * clamp(s.wait / 6, 0, 1)), 2);
        text(s.offer.label, 90, O.y + 12.5, afford ? '#fff6c2' : '#c8b8b8', 7);
      }
    }
    this.drawFloats();
  }

  /**
   * Dungeons: the four heroes, each where its own path has taken it, at the overworld hero size. In a
   * fight the stage draws them; just after one, they walk back from their battle spots.
   */
  private drawSquad(sq: Squad, objs: { y: number; draw: () => void }[], Z: number) {
    const ctx = this.ctx, g = this.game, v = this.inside!.view, b = this.battle, k = this.stageK;
    if (this.qaTrails) {
      // QA only (?qa screenshots): each hero's recent footsteps in its own colour.
      const cols = ['#ff5a5a', '#5ad0ff', '#ffe066', '#9fe070'];
      sq.w.forEach((h, i) => {
        const tr = this.qaTrails![i] ??= [];
        const l = tr.at(-1);
        if (!l || Math.hypot(l.x - h.x, l.y - h.y) > 0.12) tr.push({ x: h.x, y: h.y });
        if (tr.length > 400) tr.shift();
        for (const p of tr) box(ctx, cols[i], v.ox + (p.x + 0.5) * TILE - 1, v.oy + (p.y + 0.5) * TILE + 2, 2, 2);
      });
    }
    // 2026-12-11: the KO'd ride the sled (sled.ts) behind the last hauler, roped to it.
    const sled = !b ? sledPlan(vitalsOf(g).ko) : null;
    if (sled && sled.riders.length && sled.haulers.length) this.drawSquadSled(sq, sled.riders, sled.haulers, objs, Z);
    sq.w.forEach((h, i) => {
      const map = this.inScreen(h.x, h.y);
      if (b) return;
      if (k === 0) this.heroAt[i] = { x: map.x, y: map.y, d: 0 };
      if (sled?.riders.includes(i)) return;
      const ls = this.lastStage[i], e = ls ? k : 0;
      const sx = map.x + ((ls?.x ?? 0) - map.x) * e, sy = map.y + ((ls?.y ?? 0) - map.y) * e;
      const zx = ((sx - v.px) / v.zk + v.px) / Z, zy = ((sy - v.py) / v.zk + v.py) / Z;
      const scale = (1 + (HERO_SCALE - 1) * e) / (Z * v.zk);
      const hop = 0;   // GB-136: the victory dance (party.ts) hops by itself
      const still = !h.moving || e > 0;
      setIdle(i, still);
      objs.push({ y: h.y + i * 0.001, draw: () => {
        ctx.save();
        ctx.translate(Math.round(zx * Z) / Z, Math.round(zy * Z) / Z - hop / Z);
        ctx.scale(scale, scale);
        box(ctx, '#00000038', -8, hop - 1, 16, 3);
        drawHeroFacing(ctx, g, i, h.face, still || hop ? 0 : h.walk);
        ctx.restore();
        if (h.look && !hop) {
          // Glancing at a torch, a statue, some bones: a little "?" over the head.
          const bx = zx - 3, by = zy - 40 / Z - 7 + Math.round(Math.sin(this.clock * 4 + i)) * 0.5;
          box(ctx, ink, bx - 0.7, by - 0.7, 7.4, 7.4);
          box(ctx, '#fbf8ef', bx, by, 6, 6);
          ctx.font = `bold 6px ${PIXEL_FONT}`;
          ctx.textAlign = 'center';
          ctx.fillStyle = '#2a2438';
          ctx.fillText('?', bx + 3, by + 5.2);
        }
      } });
    });
  }

  /** A hero on an outside stair (the rooftops) stands a little higher. */
  private liftAt(x: number, y: number) {
    const m = this.inside?.map;
    if (!m?.tier) return 0;
    const cx = Math.round(x), cy = Math.round(y);
    const t = m.tiles[cy * m.w + cx];
    if (t !== T.Stairs) return 0;
    const side = m.tiles[cy * m.w + cx - 1] === T.BWall || m.tiles[cy * m.w + cx + 1] === T.BWall;
    return side && !this.underRoof(x, y) && m.tiles[(cy + 1) * m.w + cx] !== T.Road ? 7 : 0;
  }
  /** Inside a building whose roof is down (someone indoors while the leader is elsewhere). */
  private underRoof(x: number, y: number) {
    const s = this.inside;
    if (!s?.roofs) return false;
    const inB = (b: { x: number; y: number; w: number; h: number }, px: number, py: number) => px > b.x - 0.5 && px < b.x + b.w - 0.5 && py > b.y - 0.5 && py < b.y + b.h - 1.5;
    return s.roofs.some(r => inB(r.b, x, y) && !inB(r.b, s.x, s.y));
  }

  /** The interior action bar: a 16-bit window above the nav tabs with the place, progress and Leave. */
  private drawBar() {
    const ctx = this.ctx, s = this.inside!, B = BAR;
    box(ctx, ink, B.x - 1, B.y - 1, B.w + 2, B.h + 2);
    box(ctx, '#e8e8f4', B.x, B.y, B.w, B.h);
    const bands = ['#3a52d8', '#3449c8', '#2e40b6', '#2838a4', '#223092', '#1c2880'];
    const ih = B.h - 2, bh = Math.ceil(ih / bands.length);
    bands.forEach((c, i) => box(ctx, c, B.x + 1, B.y + 1 + i * bh, B.w - 2, Math.min(bh, ih - i * bh)));
    box(ctx, '#ffffff30', B.x + 1, B.y + 1, B.w - 2, 1);
    const L = LEAVE_BTN;
    const asking = !this.battle && !s.regroup && this.clock - this.leaveAsked <= LEAVE_CONFIRM_S;
    box(ctx, asking ? '#ffe066' : '#8c98d8', L.x, L.y, L.w, L.h);
    box(ctx, asking ? '#a03048' : '#1c2880', L.x + 1, L.y + 1, L.w - 2, L.h - 2);
    ctx.textAlign = 'left';
    const say = (str: string, x: number, y: number, color: string, size: number) => {
      ctx.font = `bold ${size}px ${PIXEL_FONT}`;
      ctx.fillStyle = '#0c1040';
      ctx.fillText(str, x + 1, y + 1);
      ctx.fillStyle = color;
      ctx.fillText(str, x, y);
    };
    const fit = (str: string, max: number, size: number) => {
      ctx.font = `bold ${size}px ${PIXEL_FONT}`;
      if (ctx.measureText(str).width <= max) return str;
      while (str.length > 3 && ctx.measureText(str + '…').width > max) str = str.slice(0, -1);
      return str + '…';
    };
    const m = s.map, spots = m.spots?.length ?? 0;
    const tierName = m.tier ? m.tier[0].toUpperCase() + m.tier.slice(1) : s.plan.kind === 'castle' ? 'Castle' : s.plan.kind === 'site' ? THEMES[s.plan.theme].label : this.floorLabel();
    const qv = s.quest;
    say(fit(s.plan.name, L.x - B.x - 10, 8), B.x + 6, B.y + 11, '#ffffff', 8);
    let sub: string, subColor = '#fff6a8';
    if (asking) { sub = 'Tap again to leave'; subColor = '#ffe066'; }
    else if (s.regroup) { sub = 'Everyone to the gate…'; subColor = '#c8e0ff'; }
    else if (s.note) sub = s.note.text;
    else if (qv && !qv.done) { sub = `Quest: ${qv.calls[0].label}`; subColor = '#ffe066'; }
    else if (s.hall && !s.hall.done) {
      const o = m.hall!, n = o.rooms.filter((_, i) => (this.progress().hr ?? 0) & (1 << i)).length;
      sub = aimText(s.plan.hall!, n, o.rooms.length);
    } else if (s.hall) sub = `${tierName} · claimed`;
    else if (s.plan.kind === 'site') sub = `${tierName} · a quiet visit`;
    else if (spots) {
      const found = m.spots!.filter((_, i) => this.isExplored(i)).length, rt = repTier(this.townRec().rep);
      const who = rt > 0 ? `${REP_NAMES[rt]} · ` : '';
      const what = m.keep ? ' rooms' : '';
      const tt = m.keep ? this.townRec().tt ?? 0 : 0;
      // In a town: where the leader is just now (the building, or the quarter).
      const where = m.keep ? null : whereIn(m, s.cell);
      const sights = s.stay ? `${Math.min(s.stop, m.stops.length - 1)}/${m.stops.length - 1} sights` : '';
      const head = m.keep && tt > 0 ? castleTitle(tt, s.plan.name)! : tierName;
      sub = sights ? `${where ?? tierName} · ${sights}` : where ? `${where} · ${found >= spots ? `all ${spots}` : `${found}/${spots}`} found` : m.keep ? this.keepHud(head, found, spots)
        : found >= spots ? `${head} · ${who}all ${spots}${what} found` : `${head} · ${who}exploring ${found}/${spots}${what}`;
    } else if (s.plan.kind === 'castle') {
      const tt = this.townRec().tt ?? 0;
      sub = tt > 0 ? `Castle · ${castleTitle(tt, s.plan.name)}` : `Castle · the ${s.plan.castle?.title ?? 'royal'}'s court`;
    }
    else if (m.name) sub = `${m.name} · ${s.floor + 1}/${s.plan.floors}`;
    else sub = `${this.floorLabel()} · floor ${s.floor + 1}/${s.plan.floors}`;
    say(fit(sub, L.x - B.x - 10, 7), B.x + 6, B.y + 21, subColor, 7);
    const word = s.regroup ? 'Go now' : asking ? 'Leave?' : 'Leave';
    ctx.font = `bold 7px ${PIXEL_FONT}`;
    say(word, L.x + Math.round((L.w - ctx.measureText(word).width) / 2), L.y + 11, this.battle ? '#8c98d8' : '#ffffff', 7);
  }

  /** The view from a castle tower: sky, sun, far hills in the region's colours, a road and the keep's own roofs below. */
  private drawTowerView(v: { t: number; dur: number; name: string }, s: Inside) {
    const ctx = this.ctx, k = Math.min(1, v.t / 0.5, (v.dur - v.t) / 0.5);
    if (k <= 0) return;
    const pw = W - 16, ph = 92, px = 8, py = 34 - Math.round((1 - k) * 20);
    ctx.save();
    ctx.globalAlpha = k;
    box(ctx, ink, px - 1, py - 1, pw + 2, ph + 2);
    const sky = ['#6ab8e8', '#8ccaf0', '#b0dcf4', '#d8ecf4'];
    for (let j = 0; j < 4; j++) box(ctx, sky[j], px, py + j * 10, pw, 10);
    box(ctx, '#d8ecf4', px, py + 40, pw, 20);
    const seed = hashId(s.plan.id), sunX = px + 20 + seed % (pw - 40);
    box(ctx, '#fff6c2', sunX - 5, py + 10, 10, 10); box(ctx, '#ffffff', sunX - 3, py + 12, 6, 6);
    // Clouds drifting.
    for (let c = 0; c < 3; c++) {
      const cxp = px + ((seed >>> (c * 5)) % pw + Math.floor(this.clock * (3 + c))) % pw;
      box(ctx, '#ffffff', Math.min(cxp, px + pw - 16), py + 6 + c * 9, 14, 3); box(ctx, '#ffffff', Math.min(cxp + 3, px + pw - 10), py + 4 + c * 9, 8, 2);
    }
    // Far and near hills (seeded silhouettes), a road winding away.
    const hue = REGIONS[familyOf(this.planet.regions[s.plan.region]?.palette ?? 0)]?.hue[0] ?? 110;
    const far = `hsl(${hue}, 22%, 62%)`, nearC = `hsl(${hue}, 32%, 42%)`, nearer = `hsl(${hue}, 36%, 32%)`;
    for (let x = 0; x < pw; x += 2) {
      const hx = x + px;
      const h1 = 14 + Math.round(8 * Math.sin((x + seed % 97) / 17) + 5 * Math.sin((x + seed % 53) / 7));
      box(ctx, far, hx, py + 52 - h1, 2, h1 + 8);
      const h2 = 8 + Math.round(6 * Math.sin((x + seed % 71) / 11) + 3 * Math.sin(x / 5));
      box(ctx, nearC, hx, py + 66 - h2, 2, h2 + 10);
    }
    box(ctx, nearer, px, py + 72, pw, ph - 72);
    for (let j = 0; j < 10; j++) box(ctx, '#d8c49c', px + pw / 2 + Math.round(Math.sin(j * 0.7 + seed) * (4 + j * 3)), py + 72 - j * 2, 3 + (j >> 2), 2);
    // The keep's battlements in the foreground.
    for (let x = px; x < px + pw; x += 10) { box(ctx, ink, x, py + ph - 12, 7, 12); box(ctx, THEMES[s.plan.theme].top, x + 1, py + ph - 11, 5, 11); }
    box(ctx, ink, px, py + ph - 6, pw, 6); box(ctx, THEMES[s.plan.theme].wall, px, py + ph - 5, pw, 5);
    ctx.font = `bold 7px ${PIXEL_FONT}`;
    ctx.textAlign = 'center';
    const title = `The view from ${v.name}`;
    ctx.fillStyle = '#00000080'; ctx.fillText(title, px + pw / 2 + 1, py + ph + 10);
    ctx.fillStyle = '#ffffff'; ctx.fillText(title, px + pw / 2, py + ph + 9);
    ctx.textAlign = 'left';
    ctx.restore();
  }

  /** One wandering companion in town: walking, or sitting, looking about, nodding, petting a cat. */
  private drawMate(at: (cx: number, cy: number, k: number, fn: () => void) => void, mt: Mate, k = 0.55) {
    const ctx = this.ctx, g = this.game, i = mt.i, t = this.clock;
    const walking = mt.state === 'walk';
    // GB-135: facing from the companion's own movement; at an act it keeps the way it walked in.
    let face = this.townFace.update(`mate${i}`, mt.x, mt.y);
    if (!walking && (mt.pose === 'pet' || mt.pose === 'sit')) face = mt.dir < 0 ? 'left' : 'right';
    at(mt.x, mt.y + i * 0.001, k, () => {
      box(ctx, '#00000038', -6, -1, 12, 3);
      if (mt.pose === 'pet' && !walking) {
        // A little cat at the hero's feet, tail flicking.
        const cx = mt.dir * 11, tail = Math.floor(t * 3) % 2;
        box(ctx, ink, cx - 5, -7, 10, 7);
        box(ctx, '#d8a060', cx - 4, -6, 8, 5);
        box(ctx, '#d8a060', cx + mt.dir * 3 - 1, -9, 3, 3);
        box(ctx, ink, cx + mt.dir * 3, -8, 1, 1);
        box(ctx, '#d8a060', cx - mt.dir * 5 - (mt.dir < 0 ? 0 : 1), -10 + tail, 2, 5);
      }
      if (mt.pose === 'sit' && !walking) { box(ctx, ink, -9, -6, 18, 5); box(ctx, '#8a5a34', -8, -5, 16, 3); }
      ctx.save();
      const bob = walking || mt.state === 'home' ? 0 : mt.pose === 'nod' ? -Math.round(Math.abs(Math.sin(t * 5 + i))) * 1.5
        : mt.pose === 'sit' ? 5 : mt.pose === 'pet' ? 3 + Math.round(Math.sin(t * 4)) : -Math.round(Math.sin(t * 1.6 + i) * 0.6);
      ctx.translate(0, bob);
      walker(ctx, g.heroes[i].job, face, walking ? t * (mt.pace / 3.2) + i / 7 : null, { ...heroKit(g, i), dress: heroDress(g, i), clock: t + i * 0.4 });
      ctx.restore();
    });
  }

  /** Hero damage floats and reward floats (screen space). */
  private drawFloats() {
    const ctx = this.ctx;
    ctx.font = `bold 10px ${PIXEL_FONT}`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = ink;
    // Looking around, they stay with the party.
    const us = !this.inside && this.look.on ? this.partyAt() : { x: 90, y: PARTY_Y };
    if (!us) return;
    const mid = us.x;
    let dy = us.y - PARTY_Y;
    // Above a level-up's text, not through it (the lowest reward line starts at 214).
    if (this.levelUps.length && !this.battle) dy = Math.min(dy, levelTop(this.levelUps, this.levelUps.map(u => this.headAt(u.hero))) - 216);
    for (const fl of this.heroFloats) {
      if (fl.age < 0) continue;
      ctx.globalAlpha = clamp(1.2 - fl.age * 1.3, 0, 1);
      const y = 176 + dy - fl.age * 18;
      ctx.strokeText(fl.text, mid + fl.x, y);
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, mid + fl.x, y);
    }
    for (const fl of this.rewardFloats) {
      if (fl.age < 0) continue;
      ctx.globalAlpha = clamp(1.5 - fl.age, 0, 1);
      const y = 196 + dy + fl.y - fl.age * 26;
      ctx.strokeText(fl.text, mid, y);
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, mid, y);
    }
    ctx.globalAlpha = 1;
    if (!this.battle) drawLevelUps(ctx, PIXEL_FONT, this.levelUps, this.levelAge, i => this.headAt(i));
  }

  /**
   * The defeat dimming. No combined party HP bar any more (Todd, 2026-12-10: "I don't need the
   * overall party health meter at the bottom"): each hero's own HP bar (party.ts) says it all.
   */
  private drawHp() {
    const ctx = this.ctx;
    const d = this.defeat;
    if (d) {
      // Dims to at most 45%, never black; the respawn dissolves in (design §2.8 rule 7).
      const k = d.t < FALL ? d.t / FALL * 0.3 : d.t < FALL + DIM ? 0.3 + (d.t - FALL) / DIM * 0.15 : 0.45 * (1 - (d.t - FALL - DIM) / RISE);
      ctx.globalAlpha = clamp(k, 0, 0.45);
      box(ctx, '#0a0612', 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }

  /** Weather particles; each palette's count and alpha follow its share of the ambient blend. */
  private drawWeather() {
    const ctx = this.ctx;
    const amb = this.ambient;
    const parts: [number, number][] = [[amb.a, 1 - amb.k], [amb.b, amb.k]];
    for (const [pal, w] of parts) {
      if (w < 0.03) continue;
      const wx = weatherOf(pal);
      const n = Math.round(WEATHER_COUNT * w * (1 - this.weather.wet * 0.8));
      for (let i = 0; i < n; i++) {
        const h = hash(pal * 131, i, 9);
        const speed = 0.6 + (h % 50) / 100;
        const x = (((h % W) + this.clock * wx.drift * speed - this.skyYaw * 60) % W + W) % W;
        const y = ((((h >>> 8) % 260) + this.clock * wx.fall * speed * 2) % 260 + 260) % 260 + 20;
        let a = 0.55 + 0.45 * Math.min(1, w * 1.6);
        if (wx.twinkle) a *= 0.4 + 0.6 * Math.abs(Math.sin(this.clock * 2 + i));
        ctx.globalAlpha = a;
        box(ctx, wx.color, Math.floor(x), Math.floor(y), wx.size + (i % 4 === 0 ? 1 : 0), wx.size);
      }
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Trees, peaks, rocks, reeds, cacti and palms on the chart cells in view, as billboarded pixel
   * sprites that scale with distance (pre-rendered once per look, then drawn nearest-neighbour).
   */
  /**
   * Lay out the forest backdrop for the fight starting here: nothing in open country; in or beside a
   * forest, rows of tall trees behind the foes and columns down both sides (backdrop.ts). Seeded by
   * the world seed and the party's tile; water stays open.
   */
  private makeRing(pc: { x: number; y: number }) {
    const chart = this.chart, g3 = this.g3, b = this.battle!;
    const cx = clamp(Math.floor(pc.x), 0, WIN - 1), cy = clamp(Math.floor(pc.y), 0, WIN - 1), idx = cy * WIN + cx;
    const pal = chart.biome[idx];
    const flora = BIOMES[pal]?.flora ?? 'round';
    if (!isWooded(woodsAt(chart.props, WIN, WIN, pc.x, pc.y), pal === 1)) return { trees: [], flora };
    const foeY = Math.min(...b.foes.map(m => stageFeet(m.side, m.fwd).y));
    const heroY = Math.max(...[0, 1, 2, 3].map(i => stageFeet(partySide(i), partyFwd(i, b)).y));
    const seed = hash(this.game.seed ^ 0x415b, chart.tid[idx] & 0xffff, chart.tid[idx] >>> 16);   // tid: the tile's identity hash
    const cam = camAt(this.zoom, STAGE_CLOSER), h0 = this.h0;
    // Laid out for the chase view the fight is staged in, not one still swinging back from a look around.
    const up = turn(this.pos, tangent(this.pos, this.camUp ?? this.heading), this.fightTurn), f = chart.dir(up), r = chart.dir(norm(cross(up, this.pos)));
    const trees: { v: V3; size: number; look: number }[] = [];
    for (const t of backdropRing(seed, foeY, heroY)) {
      // March out along the tree's screen column until the ground reaches its row.
      let at: { x: number; y: number } | null = null;
      for (let d = cam.dp + 1; d < cam.dp + 44; d += 0.5) {
        const lat = (t.x - CX) / cam.f * d;
        const x = pc.x + f.x * (d - cam.dp) + r.x * lat, y = pc.y + f.y * (d - cam.dp) + r.y * lat;
        if (x < 1 || y < 1 || x >= WIN - 1 || y >= WIN - 1) break;
        if (rowAt(cam, d, g3.altAt(chart, x, y) - h0) <= t.y) { at = { x, y }; break; }
      }
      if (!at) continue;
      const tile = chart.tiles[(at.y | 0) * WIN + (at.x | 0)];
      if (WATER[tile] || tile === Tile.River) continue;
      trees.push({ v: chart.fromChart(at.x, at.y), size: t.size, look: t.look });
    }
    return { trees, flora };
  }

  /** The forest backdrop ring: big trees, faded in with the staging, never cleared by the lane fade. */
  private drawRing(objs: { d: number; draw: () => void }[], cam: Cam, h0: number) {
    const ctx = this.ctx, chart = this.chart, g3 = this.g3, ring = this.ring!, alpha = this.stageK;
    const before = cam.dp + (this.fightView?.c ?? 0);
    for (const t of ring.trees) {
      const c = chart.toChart(t.v);
      if (!c) continue;
      const cc = g3.toCam(c.x, c.y);
      if (cc.d < 2) continue;
      const k = pxAt(cam, cc.d) / PX_REF * PROP_K;
      const x = colAt(cam, cc.d, cc.lat), y = rowAt(cam, cc.d, g3.altAt(chart, c.x, c.y) - h0);
      const spr = bigTree(speciesFor(ring.flora, t.look), t.size, t.look % 12);
      if (x + spr.w * k < 0 || x - spr.w * k > W || y < 0 || y - spr.h * k > H) continue;
      const occ = g3.occAt(x, cc.d - 0.6);
      if (occ < y - spr.h * k) continue;
      if (this.shadowLight) this.casters.push({ x, y, d: cc.d, k, rig: { body: 'tree', height: spr.h, width: spr.w }, clip: true, draw: cx => { cx.globalAlpha *= alpha; cx.drawImage(spr.c, -spr.ox, -spr.oy); } });
      // Seen from another side, the trees between the camera and the fight step out of the way.
      const see = this.look.yaw && cc.d < before ? this.laneFade(x - spr.w * k / 2, y - spr.h * k, x + spr.w * k / 2, y) : 1;
      if (see <= 0.01) continue;
      objs.push({ d: cc.d, draw: () => {
        ctx.globalAlpha = alpha * see;
        const dx = Math.round(x - spr.ox * k), dy = Math.round(y - spr.oy * k);
        const w = Math.max(1, Math.round(spr.c.width * k)), hh = Math.max(1, Math.round(spr.c.height * k));
        if (occ < y) {
          ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, Math.ceil(occ)); ctx.clip();
          ctx.drawImage(spr.c, dx, dy, w, hh);
          ctx.restore();
        } else ctx.drawImage(spr.c, dx, dy, w, hh);
        ctx.globalAlpha = 1;
      } });
    }
  }

  /** Lava at a chart point (lava-bank.ts). */
  private readonly lavaAt = (x: number, y: number) => x >= 0 && y >= 0 && x < WIN && y < WIN && this.chart.tiles[(y | 0) * WIN + (x | 0)] === Tile.Lava;
  /** Any lava within the heroes' reach of the party? */
  private lavaNear(pc: { x: number; y: number }) {
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (this.lavaAt(pc.x + x, pc.y + y)) return true;
    return false;
  }

  /**
   * Solid footprints (trunks, rocks) within a few tiles of the party, where drawProps stands them
   * (same jitter inside the tile, same props left out), for the heroes to walk round (sidestep.ts).
   */
  private nearFeet(pc: { x: number; y: number }): Obstacle[] {
    const chart = this.chart, g3 = this.g3, { rx, ry } = this.camAxes, out = this.feet, R = 4;
    out.length = 0;
    const x0 = Math.max(1, Math.floor(pc.x) - R), x1 = Math.min(WIN - 2, Math.floor(pc.x) + R);
    const y0 = Math.max(1, Math.floor(pc.y) - R), y1 = Math.min(WIN - 2, Math.floor(pc.y) + R);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const idx = cy * WIN + cx, prop = chart.props[idx];
      if (!prop || prop === Prop.Reed) continue;
      const h = chart.tid[idx];
      const px = cx + 0.25 + ((h >>> 9) & 7) / 7 * 0.5, py = cy + 0.35 + ((h >>> 12) & 7) / 7 * 0.5;
      const pg = g3.gradeAt(chart, px, py);
      if (pg > 3 && (prop === Prop.Rock || prop === Prop.SnowRock)) continue;
      if (pg > G1 && BLOCKED[chart.tiles[idx]] && prop !== Prop.Tree && prop !== Prop.Palm) continue;
      const r = prop === Prop.Tree ? footprint('tree', chart.tsize[idx]) : prop === Prop.Palm ? footprint('palm', chart.tsize[idx])
        : prop === Prop.Peak ? footprint('peak') : footprint('rock');
      if (r > 0) out.push({ x: px, y: py, r });
    }
    this.lively.feet(pc, R, out);   // [lively] barns by the farms
    // Landmarks and other standing places (ruins, pillars, towers, statues, shrines, wrecks): their
    // solid base as drawn (landmarkFeet / placeFeet), across the picture, i.e. along the camera's right.
    for (const q of chart.pois) {
      if (Math.abs(q.cx - pc.x) > R + 3 || Math.abs(q.cy - pc.y) > R + 3) continue;
      if (this.sculpture(q)) continue;   // 3D: its solid tiles, below
      placeObstacles(q.kind, this.lmSpec(q), q.cx, q.cy, rx, ry, out);
      // A castle without a laid-out structure keeps its old ring of wall footprints; the others are walls in the tiles.
      if (q.kind === 'castle' && !peekStructure(this.game.seed, q.id)) castleWalls(q.cx, q.cy, rx, ry, out);
    }
    // 3D landmarks (landmark3d.ts): every solid tile of the stones, trunks and pillars near the party, so
    // a hero off the walked line still steps round them (the walked line keeps off them as walls).
    for (const { s, ox, oy } of chart.structs ?? []) {
      if (s.kind !== 'landmark') continue;
      const S = 2 * s.ext + 1;
      for (let y = Math.max(0, Math.floor(pc.y - oy - R) + s.ext); y <= Math.min(S - 1, Math.ceil(pc.y - oy + R) + s.ext); y++)
        for (let x = Math.max(0, Math.floor(pc.x - ox - R) + s.ext); x <= Math.min(S - 1, Math.ceil(pc.x - ox + R) + s.ext); x++)
          if (s.code[y * S + x] === CODE_SOLID) out.push({ x: ox + x - s.ext, y: oy + y - s.ext, r: 0.62 });
    }
    // Treasure chests (Todd, 2026-12-12: "Sometimes after they open a treasure chest, they'll just walk
    // right through it. Can you make them walk around it?"). Chests were never footprints, so the heroes
    // walked through an opened one left sitting there. Every chest is solid, closed or opened: the one
    // waiting to be opened, the one opening now, and the opened, empty ones kept in the save. The party
    // still reaches a chest to open it: it opens from about 1.3 tiles off, outside the footprint.
    if (!this.boat) {
      const add = (q: V3 | null | undefined) => {
        const c = q ? chart.toChart(q) : null;
        if (c && Math.abs(c.x - pc.x) <= R + 1 && Math.abs(c.y - pc.y) <= R + 1) out.push({ x: c.x, y: c.y, r: CHEST_R });
      };
      add(this.treasure?.p);
      add(this.opening?.p);   // opened chests are scenery that fades away: never solid (a pile of them once held the party)
    }
    return out;
  }

  /**
   * Tree sprite reach (0.45..1 of horizon.ts PROP_FULL/PROP_END), adapted each frame to the sprite
   * budget (horizon.ts nextReach): in a dense forest the far sprites hand over to canopy impostors
   * sooner (the ground renderer reads the same reach), so a phone never draws thousands of sprites.
   */
  private propReach = 1;
  /** Prop sprites queued last frame (the budget's count; tests and the shot tools read it). */
  propN = 0;

  /** Whether a prop with its feet at canvas (x, y) stands in the fight's arena (arena.ts). */
  private clears(x: number, y: number) {
    if (this.fightView) { const g = stageFrom(this.fightView, x, y); return !!g && cleared(this.arena, g); }
    const q = stagePx(x, y, this.mini);
    return cleared(this.arena, groundAt(q.x, q.y));
  }

  /** Opacity of a prop with this canvas box: faded where it overlaps the battle lane (lane.ts). */
  private laneFade(x0: number, y0: number, x1: number, y1: number) {
    if (!this.lane || this.laneT <= 0) return 1;
    const a = stagePx(x0, y0, this.mini), b = stagePx(x1, y1, this.mini);
    const l = this.lane, fade = laneAlpha({ x0: a.x, y0: a.y, x1: b.x, y1: b.y }, l, this.laneT), yaw = Math.abs(this.look.yaw);
    if (fade === 1 || !this.fightView || !yaw) return fade;
    // As the view goes round the fight a prop thins out the further it comes before it, so none pops.
    return 1 - (1 - fade) * clamp(Math.min(b.x - l.x0, l.x1 - a.x, b.y - l.y0, l.y1 - a.y) / (12 * Math.min(1, yaw / 0.2)), 0, 1);
  }

  private drawProps(objs: { d: number; draw: () => void }[], cam: Cam, h0: number) {
    const enhanced = lighting();
    const ctx = this.ctx, chart = this.chart, g3 = this.g3;
    // Trees stand on every side of the party (Todd 2026-12-13: "It looks like no trees are ever drawn
    // that are behind me"): no cut at the party's depth any more (up high, t419u, everything nearer
    // than the party was left out), and a tree whose feet are below the bottom of the screen still
    // stands if its crown reaches up into view. One standing between the camera and the party turns
    // see-through where it covers them (xray below), at every camera height.
    // Past PROP_END tiles from the party (or too small to read) a tree is a canopy impostor in the
    // ground (horizon.ts): sprites fade out over the hand-over by party distance, so nothing pops.
    const reach = this.propReach;
    // Loose stones and tufts are specks from up high: they fade out as the camera climbs (horizon.ts calmAt).
    const small = Math.min(1, 2 - 2 * calmAt(cam.f / cam.dp));   // whole up to the hilltop, gone at bird's-eye
    const dMin = 1.2, dMax = cam.dp + PROP_END * reach + 1;
    const pc = chart.toChart(this.viewP ?? this.pos) ?? { x: WIN / 2, y: WIN / 2 };
    // Where the party stands on screen (the chase view's PARTY_Y; up high, on the ground at its depth).
    const us = this.partyAt(), partyY = us?.y ?? -999, partyX = us?.x ?? -999;
    // Camera-space axes (inlined toCam: no object per chart cell each frame).
    const gx = g3.camX, gy = g3.camY, grx = g3.rx, gry = g3.ry, gfx = g3.fx, gfy = g3.fy, gdet = g3.det;
    // Only the cells inside the view's reach: a box round the party PROP_END wide, plus the camera.
    const R = Math.ceil(PROP_END * reach + 2);
    const x0 = Math.max(1, Math.floor(Math.min(pc.x, gx)) - R), x1 = Math.min(WIN - 2, Math.ceil(Math.max(pc.x, gx)) + R);
    const y0 = Math.max(1, Math.floor(Math.min(pc.y, gy)) - R), y1 = Math.min(WIN - 2, Math.ceil(Math.max(pc.y, gy)) + R);
    const sbs = this.shotBox;   // an arrival's landmark: what stands before it thins out
    let n = 0;
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const idx = cy * WIN + cx;
        // Clustered layout (flora.ts, t299u): groves, outcrops and clearings, laid out per chart rebuild.
        const prop = chart.props[idx];
        if (!prop) continue;
        const h = chart.tid[idx];
        const px = cx + 0.25 + ((h >>> 9) & 7) / 7 * 0.5, py = cy + 0.35 + ((h >>> 12) & 7) / 7 * 0.5;
        const ddx = px - gx, ddy = py - gy;
        const cd = (ddx * gry - ddy * grx) / gdet;
        if (cd < dMin || cd > dMax) continue;
        const clat = (gfx * ddy - gfy * ddx) / gdet;
        if (Math.abs(clat) > cd * 0.46 + 2) continue;
        const c = { d: cd, lat: clat };
        const k0 = pxAt(cam, c.d) / PX_REF * PROP_K;
        const fade = propFade(Math.hypot(px - pc.x, py - pc.y), pxAt(cam, c.d), reach) * (prop === Prop.Tree || prop === Prop.Palm || prop === Prop.Peak ? 1 : small);
        if (fade <= 0.02) continue;
        const x = colAt(cam, c.d, c.lat), y = rowAt(cam, c.d, g3.altAt(chart, px, py) - h0);
        // Feet below the screen: still drawn while the tallest crown (old growth, ~100 art px) shows.
        if (x < -70 || x > W + 70 || y < 0 || y - 104 * k0 > H) continue;
        // Past the detailed ground in this column the low-res far field stands at other heights: a
        // prop there would hang in the air over it (the floating rocks on mountainsides).
        if (c.d > g3.nearReach(x) - 0.8) continue;
        // Nothing loose rests on a sheer face: a rock there looked like a sticker on a wall.
        // Cliff rock (steeper than a walkable slope, pass 3) carries nothing either: tufts and stones
        // stuck to it read as ledges the party could climb.
        const pg = g3.gradeAt(chart, px, py);
        if (pg > 3 && (prop === Prop.Rock || prop === Prop.SnowRock)) continue;
        if (pg > G1 && BLOCKED[chart.tiles[idx]] && prop !== Prop.Tree && prop !== Prop.Palm) continue;
        const pal = chart.biome[idx];
        const v = (h >>> 16) & 3, look = h % 6;
        // Trees come in sizes (flora.ts, t383u): saplings keep the small flora sprite, young, mature
        // and old-growth trees are drawn at their real height (trees.ts), several heroes tall.
        const size = prop === Prop.Tree || prop === Prop.Palm ? chart.tsize[idx] : 0;
        let spr: Billboard;
        let k = k0, top = 50, half = 12;
        if (size > 0) {
          // The species laid out with the props (tree-species.ts): by biome, water, rock, snow, flowers, dark places.
          const sp = speciesOfCode(chart.tspec[idx]) ?? (prop === Prop.Palm ? 'palm' : speciesFor(BIOMES[pal]?.flora ?? 'round', look));
          const t = bigTree(sp, size, (h >>> 3) % 12);
          spr = t; top = t.h; half = t.w / 2;
        }
        else if (prop === Prop.Reed) spr = billboard(`reed|${look}`, c2 => reeds(c2, h % 97));
        else if (prop === Prop.SnowRock) spr = billboard(`snowrock|${pal}|${look}`, c2 => { rock(c2, pal, look * 7919); box(c2, '#eef4fb', -3, -7, 6, 2); });
        else if (prop === Prop.Peak) { spr = billboard(`peak|${pal}|${look}`, c2 => peak(c2, pal, look * 7919)); k *= 1.15; }
        else if (prop === Prop.Tree) spr = billboard(`tree|${pal}|${look}|${v}`, c2 => tree(c2, 0, 0, 0.8 + v / 10, pal, look * 7919));
        // A shore sapling that is not a palm (a snowy beach's fir, tree-species.ts) keeps its biome's small tree.
        else if (prop === Prop.Palm && chart.tspec[idx] && speciesOfCode(chart.tspec[idx]) !== 'palm') spr = billboard(`tree|${pal}|${look}|${v}`, c2 => tree(c2, 0, 0, 0.8 + v / 10, pal, look * 7919));
        else if (prop === Prop.Palm) spr = billboard(`palm|${look}`, c2 => tree(c2, 0, 0, 0.8, 6, look * 7919));
        else spr = billboard(`rock|${pal}|${look}`, c2 => rock(c2, pal, look * 7919));
        const occ = g3.occAt(x, c.d - 0.6);
        if (occ < y - top * k) continue;
        // A prop standing between the camera and the party turns see-through where it covers them
        // (a big tree's whole crown counts).
        const bx0 = x - half * k, bx1 = x + half * k, by0 = y - top * k;
        const xray = c.d < cam.dp + 0.6 && y > partyY - 30 && bx1 > partyX - 40 && bx0 < partyX + 40 && by0 < partyY;
        // During a fight on the map, props in the battle lane fade out (lane.ts, t299u). The box is
        // the sprite's visible core (the small sprites' 64x80 canvas has empty margins around the art).
        // Props standing in the arena (between and around the fighters, by their feet on the stage)
        // shrink and fade out as the fight locks in (arena.ts, t401u).
        const ar = this.arena && this.arenaT > 0 && this.clears(x, y) ? arenaLook(this.arenaT) : null;
        let la = this.laneFade(bx0, by0, bx1, y + 2 * k) * (ar ? ar.alpha : 1) * fade;
        // Before an arrival's landmark or heroes: thinner the more it covers them, so none pops as the camera goes round.
        for (const q of sbs) la *= 1 - 0.85 * q.w * clamp(Math.min(bx1 - q.x0, q.x1 - bx0, y - q.y0, q.y1 - by0) / 10, 0, 1) * clamp((q.d - c.d) / 1.5, 0, 1);
        if (la <= 0.01) continue;
        const ks = k * (ar ? ar.scale : 1);
        n++;
        if (this.shadowLight) this.casters.push({ x, y, d: c.d, k: ks, rig: !enhanced ? undefined : prop === Prop.Tree || prop === Prop.Palm
          ? { body: 'tree', height: size ? top : 24, width: size ? half*2 : 17 }
          : { body: 'rock', height: prop === Prop.Peak ? 27 : 10, width: 15 }, clip: true, draw: cx => { cx.globalAlpha *= la; cx.drawImage(spr.c, -spr.ox, -spr.oy); } });
        objs.push({ d: c.d, draw: () => {
          const w = spr.c.width * ks, hh = spr.c.height * ks;
          ctx.globalAlpha = (xray ? (size > 1 ? 0.3 : 0.4) : 1) * la;
          const dx = Math.round(x - spr.ox * ks), dy = Math.round(y - spr.oy * ks);
          ctx.save();
          g3.clipOcc(ctx, dx, dx + w, c.d - 0.6, null, c.d - 0.6, dy + hh);
          if (size && enhanced && hh>28 && this.perf.lvl<2 && !WILD_STILL()) {
            // Keep the trunk rooted while wind moves the two crown layers.
            const sway = Math.round(Math.sin(this.clock*1.6+(h&15))*Math.min(2,hh/44));
            let prev = 0;
            for (const end of [.32,.63,1]) {
              const y0 = Math.round(hh*prev), y1 = Math.round(hh*end);
              const a = Math.round(spr.c.height*prev), b = Math.round(spr.c.height*end);
              ctx.drawImage(spr.c,0,a,spr.c.width,b-a,dx+(prev===0?sway:prev<.6?Math.round(sway*.5):0),dy+y0,Math.round(w),y1-y0);
              prev = end;
            }
          } else ctx.drawImage(spr.c, dx, dy, Math.max(1, Math.round(w)), Math.max(1, Math.round(hh)));
          ctx.restore();
          ctx.globalAlpha = 1;
        } });
      }
    }
    this.propN = n;
    this.propReach = nextReach(reach, n);
  }
}

/** Reduced motion (the OS setting): wildlife stands still. */
const WILD_STILL = (() => { let m: MediaQueryList | null = null; return () => { try { m ??= matchMedia('(prefers-reduced-motion: reduce)'); return m.matches; } catch { return false; } }; })();

/** Which sprite an animal shows this frame. */
function wildPose(a: Animal, clock: number): WildPose {
  const flap = Math.floor(clock * 8 + a.m * 0.37) % 2 ? 'fly1' : 'fly0';
  if (a.kind === 'flyer' || a.kind === 'owl' || a.state === 'fly') return a.kind === 'owl' && Math.floor(clock * 1.5) % 3 ? 'fly1' : flap;
  if (a.state === 'dip') return 'dip';
  if (a.kind === 'lizard') return Math.floor(clock * 14) % 2 ? 'run1' : 'run0';
  if (a.state === 'flee') return (a.kind === 'deer' || a.kind === 'rabbit') ? (Math.floor(clock * 7 + a.m) % 2 ? 'run1' : 'run0') : Math.floor(clock * 8) % 2 ? 'walk1' : 'walk0';
  if (a.state === 'walk') return a.kind === 'rabbit' ? (Math.sin(clock * 9 + a.m) > 0 ? 'run0' : 'stand') : Math.floor(clock * 4 + a.m * 0.5) % 2 ? 'walk1' : 'walk0';
  // Grazing: head down, now and then up to look about (and birds peck in bursts).
  if (a.state === 'graze') return Math.floor(a.age * 1.3 + a.m) % 4 === 3 ? 'stand' : 'graze';
  return 'stand';
}

/** A pre-rendered prop sprite: canvas plus the feet point inside it. */
interface Billboard { c: HTMLCanvasElement; ox: number; oy: number }
const BILLBOARDS = new Map<string, Billboard>();
/** Render a standing sprite once (feet at the origin) and keep it; LRU-capped. */
function billboard(key: string, draw: (ctx: CanvasRenderingContext2D) => void): Billboard {
  let b = BILLBOARDS.get(key);
  if (b) return b;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 80;
  const x = c.getContext('2d')!;
  x.imageSmoothingEnabled = false;
  x.translate(32, 74);
  draw(x);
  b = { c, ox: 32, oy: 74 };
  BILLBOARDS.set(key, b);
  if (BILLBOARDS.size > 400) BILLBOARDS.delete(BILLBOARDS.keys().next().value!);
  return b;
}
