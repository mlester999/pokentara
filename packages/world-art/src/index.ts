/**
 * @pokentara/world-art — the original procedural Pokentara art and world
 * content, shared by the game runtime (Phaser textures) and the website
 * (canvas hero scene). Framework-free: every painter is a deterministic
 * function from palette + content data to an HTMLCanvasElement.
 */
export {
  worldPalette,
  playerPalette,
  wardenPalette,
  keeperPalette,
  px,
  mulberry32,
  makeCanvas,
  fillEllipse,
  type CharacterPalette,
} from './palette';
export {
  FRAME_W,
  FRAME_H,
  SHEET_COLS,
  DIRECTION_ROWS,
  paintCharacterSheet,
  paintHumanFrame,
  paintPortraitDataUrl,
  type CharacterVariant,
  type HairStyleId,
  type FrameStyle,
  type PaintedSheet,
} from './character';
export {
  getHumanPose,
  type ArmPose,
  type BodyFacing,
  type HumanLayer,
  type HumanPose,
  type LegPose,
} from './pose';
export {
  APPEARANCE_SKIN_TONES,
  APPEARANCE_HAIR_COLORS,
  APPEARANCE_OUTFITS,
  APPEARANCE_ACCENTS,
  APPEARANCE_HAIR_STYLES,
  APPEARANCE_BODY_VARIANTS,
  appearancePalette,
  paintAppearanceSheet,
  paintAppearancePortraitDataUrl,
  type AppearanceInput,
} from './appearance';
export { paintGround } from './ground';
export {
  paintBarrel,
  paintBed,
  paintBuilding,
  paintBush,
  paintCrate,
  paintFountainFrames,
  paintGlow,
  paintLamp,
  paintLantern,
  paintNoticeBoard,
  paintPlant,
  paintShadow,
  paintShelf,
  paintSparkleFrames,
  paintStool,
  paintTable,
  paintTree,
} from './props';
export {
  worldWidthPx,
  worldHeightPx,
  allColliders,
  GLOWING_PROP_KINDS,
  type MapContent,
  type TerrainKind,
  type PropKind,
  type PropPlacement,
  type NpcPlacement,
  type InteractionEffect,
  type InteractableContent,
  type PondDef,
} from './content/types';
export { dawnrootCrossing } from './content/dawnroot';
export { dawnrootLodge } from './content/lodge';
export { worldMaps, getMapById, mapTransitions, areaMusic } from './content/registry';
