import { itemAtlas } from '../game/crafting/ItemAtlas.js';
import { textureAtlas } from '../game/world/TextureAtlas.js';
import { getBlockDef } from '../game/world/Blocks.js';
import { label } from '../game/crafting/Inventory.js';

const icons = new Map();
function icon(id) {
  if (id === 22) return itemAtlas.getItemIcon('torch');
  if (typeof id === 'string') return itemAtlas.getItemIcon(id);
  if (icons.has(id)) return icons.get(id);
  const def = getBlockDef(id),
    t = def.textures;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 48;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const face = (tile, shade, ...matrix) => {
    ctx.setTransform(...matrix);
    ctx.drawImage(textureAtlas.textures[tile] || textureAtlas.textures.stone, 0, 0, 16, 16);
    ctx.fillStyle = 'rgba(10,20,36,' + shade + ')';
    ctx.fillRect(0, 0, 16, 16);
  };
  if (def.isPlantOrMesh) face(t.all, 0, 3, 0, 0, 3, 0, 0);
  else {
    face(t.front || t.south || t.side || t.all, 0.1, 1.25, 0.625, 0, 1.375, 4, 13);
    face(t.east || t.side || t.all, 0.32, 1.25, -0.625, 0, 1.375, 24, 23);
    face(t.top || t.all, 0, 1.25, 0.625, -1.25, 0.625, 24, 3);
  }
  icons.set(id, canvas.toDataURL());
  return icons.get(id);
}

export function ItemSlot({ item, selected, onClick, onRight, number, title, disabled }) {
  const desc = title || (item ? label(item.id) : 'Empty');
  return (
    <button
      className={'slot' + (selected ? ' selected' : '')}
      disabled={disabled}
      title={desc}
      data-item={item?.id}
      aria-pressed={!!selected}
      aria-label={desc}
      onClick={onClick}
      onContextMenu={(e) => {
        e.preventDefault();
        onRight?.();
      }}
    >
      {number && <small>{number}</small>}
      {item && (
        <>
          <img draggable="false" src={icon(item.id)} alt="" />
          {item.count > 1 && <b>{item.count}</b>}
          {item.durability && (
            <i
              className="wear"
              role="meter"
              aria-label="Durability"
              aria-valuenow={item.durability}
              aria-valuemin={0}
              aria-valuemax={item.maxDurability}
            >
              <span
                style={{
                  width: (item.durability * 100) / item.maxDurability + '%',
                  backgroundColor: item.durability < item.maxDurability * 0.2 ? '#ff6145' : '#7eeb9a',
                }}
              />
            </i>
          )}
        </>
      )}
    </button>
  );
}
