// ==========================================
//   PART 1: SETUP, VARIABLES, & ASSET LOADER
// ==========================================

let gameState = "menu";

const mainMenu = document.getElementById("mainMenu");
const characterMenu = document.getElementById("characterMenu");
const playBtn = document.getElementById("playBtn");
const charactersBtn = document.getElementById("charactersBtn");
const backBtn = document.getElementById("backBtn");

playBtn.addEventListener("click", () => {

    gameState = "publicZone";

    mainMenu.style.display = "none";
    characterMenu.style.display = "none";
    canvas.style.display = "block";
});

charactersBtn.addEventListener("click", () => {

    mainMenu.style.display = "none";
    characterMenu.style.display = "block";
});

backBtn.addEventListener("click", () => {

    characterMenu.style.display = "none";
    mainMenu.style.display = "block";
});

// --- 1. NETWORK & CANVAS SETUP ---
const socket = io(); // Connect to the Node.js server via WebSocket pipe
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

// Force the browser to render sharp, crisp arcade pixels when scaled up
ctx.imageSmoothingEnabled = false;

// --- 2. GLOBAL ARCHITECTURE & DATA STRUCTURES ---
const spriteWidth = 128;
const spriteHeight = 128;
const groundY = canvas.height - spriteHeight;

// Physics / Movement Config
const moveSpeed = 5;
const gravity = 0.8;
const jumpStrength = -10;

// Blast Projectile Constants
const blastSpeed = 18;
const blastWidth = 48;
const blastHeight = 48;

// Animation Timing Constants
const frameSpeed = 3;
const attackFrameSpeed = 1;
const spellFrameSpeed = 2;

const normalTotalFrames = 12;
const spellTotalFrames = 18;

// Network Game State Storage
let localPlayer = null;  // Stores your character data object once synced with the server
let otherPlayers = {};   // Object map storing all online opponents connected to the session
const blasts = [];       // Array tracking active blast orbs flying across the arena

// --- 3. AUTOMATIC IMAGE LOADING LOOP ---
const background = new Image();
background.src = "background.png";

const blastImage = new Image();
blastImage.src = "Blast.png";

const idleImages = [];
const walkImages = [];
const attackImages = [];
const spellImages = [];
let imagesLoaded = 0;

const totalRequiredImages = (normalTotalFrames * 3) + spellTotalFrames + 2;

background.onload = () => { imagesLoaded++; };
blastImage.onload = () => { imagesLoaded++; };

const maxLoopCount = Math.max(normalTotalFrames, spellTotalFrames);
for (let i = 0; i < maxLoopCount; i++) {
    const frameNumber = String(i).padStart(3, '0');

    if (i < normalTotalFrames) {
        const imgIdle = new Image();
        imgIdle.src = `Wraith_01_Idle_${frameNumber}.png`;
        idleImages.push(imgIdle);
        imgIdle.onload = () => { imagesLoaded++; };

        const imgWalk = new Image();
        imgWalk.src = `Wraith_01_Moving Forward_${frameNumber}.png`;
        walkImages.push(imgWalk);
        imgWalk.onload = () => { imagesLoaded++; };

        const imgAttack = new Image();
        imgAttack.src = `Wraith_01_Attack_${frameNumber}.png`;
        attackImages.push(imgAttack);
        imgAttack.onload = () => { imagesLoaded++; };
    }

    if (i < spellTotalFrames) {
        const imgSpell = new Image();
        imgSpell.src = `Wraith_01_Casting Spells_${frameNumber}.png`;
        spellImages.push(imgSpell);
        imgSpell.onload = () => { imagesLoaded++; };
    }
}
// ==========================================
//   PART 2: NETWORK, CONTROLS, & GAME LOOP
// ==========================================

// --- 4. SOCKET.IO NETWORK LISTENERS ---
socket.on('currentPlayers', (serverPlayers) => {
    Object.keys(serverPlayers).forEach((id) => {
        if (id === socket.id) {
            localPlayer = serverPlayers[id];
            localPlayer.velocityY = 0;
            localPlayer.gameTicks = 0;
        } else {
            otherPlayers[id] = serverPlayers[id];
        }
    });
});

socket.on('newPlayer', (playerInfo) => {
    otherPlayers[playerInfo.id] = playerInfo;
});

socket.on('playerMoved', (playerInfo) => {
    if (otherPlayers[playerInfo.id]) {
        otherPlayers[playerInfo.id] = playerInfo;
    }
});

socket.on('playerDisconnected', (id) => {
    delete otherPlayers[id];
});

// --- 5. LOCAL INPUT CONTROLS ---
const keys = { a: false, d: false, w: false, ArrowLeft: false, ArrowRight: false, ArrowUp: false, ' ': false };

window.addEventListener("keydown", (event) => {
    const keyName = event.key === " " ? " " : event.key;
    if (keyName in keys) keys[keyName] = true;
});

window.addEventListener("keyup", (event) => {
    const keyName = event.key === " " ? " " : event.key;
    if (keyName in keys) keys[keyName] = false;
});

window.addEventListener("contextmenu", event => event.preventDefault());

window.addEventListener("mousedown", (event) => {
    if (localPlayer && !localPlayer.isAttacking && !localPlayer.isCastingSpell) {
        if (event.button === 0) {
            localPlayer.isAttacking = true;
            localPlayer.currentFrame = 0;
            localPlayer.gameTicks = 0;
            sendUpdateToServer();
        } else if (event.button === 2) {
            localPlayer.isCastingSpell = true;
            localPlayer.hasFiredSpellBlast = false;
            localPlayer.currentFrame = 0;
            localPlayer.gameTicks = 0;
            sendUpdateToServer();
        }
    }
});

function sendUpdateToServer() {
    if (localPlayer) {
        socket.emit('playerMovement', {
            x: localPlayer.x,
            y: localPlayer.y,
            facingDirection: localPlayer.facingDirection,
            isMoving: localPlayer.isMoving,
            isJumping: localPlayer.isJumping,
            isAttacking: localPlayer.isAttacking,
            isCastingSpell: localPlayer.isCastingSpell,
            currentFrame: localPlayer.currentFrame
        });
    }
}

// --- 6. CORE GAME LOOP ENGINE ---
function gameLoop() {

    if (gameState !== "publicZone") {
        requestAnimationFrame(gameLoop);
        return;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (localPlayer) {
        localPlayer.isMoving = false;
        const isBusyOnGround = (localPlayer.isAttacking || localPlayer.isCastingSpell) && !localPlayer.isJumping;

        if (!isBusyOnGround) {
            if (keys.a || keys.ArrowLeft) {
                localPlayer.x -= moveSpeed;
                localPlayer.facingDirection = -1;
                localPlayer.isMoving = true;
            }
            if (keys.d || keys.ArrowRight) {
                localPlayer.x += moveSpeed;
                localPlayer.facingDirection = 1;
                localPlayer.isMoving = true;
            }
        }

        if ((keys.w || keys.ArrowUp || keys[' ']) && !localPlayer.isJumping) {
            localPlayer.velocityY = jumpStrength;
            localPlayer.isJumping = true;
        }

        localPlayer.velocityY += gravity;
        localPlayer.y += localPlayer.velocityY;

        if (localPlayer.y >= groundY) {
            localPlayer.y = groundY;
            localPlayer.velocityY = 0;
            localPlayer.isJumping = false;
        }

        if (localPlayer.x < 0) localPlayer.x = 0;
        if (localPlayer.x > canvas.width - spriteWidth) localPlayer.x = canvas.width - spriteWidth;

        sendUpdateToServer();

        if (localPlayer.isCastingSpell && !localPlayer.hasFiredSpellBlast && localPlayer.currentFrame === 3) {
            localPlayer.hasFiredSpellBlast = true;
            const startX = localPlayer.facingDirection === 1 ? (localPlayer.x + spriteWidth - 20) : (localPlayer.x - blastWidth + 20);
            const startY = localPlayer.y + (spriteHeight / 2) - (blastHeight / 2);

            blasts.push({
                x: startX, y: startY, dir: localPlayer.facingDirection, angle: 0
            });
        }
    }

    if (imagesLoaded === totalRequiredImages) {
        ctx.drawImage(background, 0, 0, canvas.width, canvas.height);

        for (let i = blasts.length - 1; i >= 0; i--) {
            let blast = blasts[i];
            blast.x += blastSpeed * blast.dir;
            blast.angle += 1;

            ctx.save();
            ctx.translate(blast.x + blastWidth / 2, blast.y + blastHeight / 2);
            ctx.rotate(blast.angle);
            if (blast.dir === -1) ctx.scale(-1, 1);
            ctx.drawImage(blastImage, -blastWidth / 2, -blastHeight / 2, blastWidth, blastHeight);
            ctx.restore();

            if (blast.x < -blastWidth || blast.x > canvas.width) {
                blasts.splice(i, 1);
            }
        }

        if (localPlayer) {
            ctx.save();
            if (localPlayer.facingDirection === -1) {
                ctx.translate(localPlayer.x + spriteWidth / 2, localPlayer.y + spriteHeight / 2);
                ctx.scale(-1, 1);
                ctx.translate(-(localPlayer.x + spriteWidth / 2), -(localPlayer.y + spriteHeight / 2));
            }

            let mySpriteArray = idleImages;
            if (localPlayer.isCastingSpell) mySpriteArray = spellImages;
            else if (localPlayer.isAttacking) mySpriteArray = attackImages;
            else if (localPlayer.isMoving && !localPlayer.isJumping) mySpriteArray = walkImages;

            ctx.drawImage(mySpriteArray[localPlayer.currentFrame], localPlayer.x, localPlayer.y, spriteWidth, spriteHeight);
            ctx.restore();
        }

        Object.keys(otherPlayers).forEach((id) => {
            const player = otherPlayers[id];
            ctx.save();
            if (player.facingDirection === -1) {
                ctx.translate(player.x + spriteWidth / 2, player.y + spriteHeight / 2);
                ctx.scale(-1, 1);
                ctx.translate(-(player.x + spriteWidth / 2), -(player.y + spriteHeight / 2));
            }

            let enemySpriteArray = idleImages;
            if (player.isCastingSpell) enemySpriteArray = spellImages;
            else if (player.isAttacking) enemySpriteArray = attackImages;
            else if (player.isMoving && !player.isJumping) enemySpriteArray = walkImages;

            ctx.drawImage(enemySpriteArray[player.currentFrame], player.x, player.y, spriteWidth, spriteHeight);
            ctx.restore();
        });

        if (localPlayer) {
            localPlayer.gameTicks++;
            let speedLimit = frameSpeed;
            let maxFrames = normalTotalFrames;

            if (localPlayer.isCastingSpell) { speedLimit = spellFrameSpeed; maxFrames = spellTotalFrames; }
            else if (localPlayer.isAttacking) { speedLimit = attackFrameSpeed; maxFrames = normalTotalFrames; }

            if (localPlayer.gameTicks >= speedLimit) {
                localPlayer.gameTicks = 0;
                localPlayer.currentFrame++;

                if (localPlayer.currentFrame >= maxFrames) {
                    localPlayer.currentFrame = 0;
                    localPlayer.isAttacking = false;
                    localPlayer.isCastingSpell = false;
                    sendUpdateToServer();
                }
            }
        }
    } else {
        ctx.fillStyle = "white";
        ctx.font = "20px Arial";
        ctx.fillText("Loading Game Assets (" + imagesLoaded + "/" + totalRequiredImages + ")...", 20, 30);
    }

    requestAnimationFrame(gameLoop);
}

gameLoop();
