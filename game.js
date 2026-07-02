// ==========================================
// GAME STATE
// ==========================================
let gameState = "menu";

let socket = null;
let localPlayer = null;
let otherPlayers = {};
const blasts = [];

// ==========================================
// VOICE CHAT VARIABLES
// ==========================================

let localStream = null;
const peerConnections = {};

let username = localStorage.getItem("username");

// ==========================================
// CANVAS
// ==========================================
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

canvas.style.display = "none";
ctx.imageSmoothingEnabled = false;

// ==========================================
// CONFIG
// ==========================================
const spriteWidth = 128;
const spriteHeight = 128;
const groundY = canvas.height - spriteHeight;

const moveSpeed = 5;
const gravity = 0.8;
const jumpStrength = -10;

// ==========================================
// ASSETS
// ==========================================
const background = new Image();
background.src = "background.png";

const blastImage = new Image();
blastImage.src = "Blast.png";

const idleImages = [];
const walkImages = [];
const attackImages = [];
const spellImages = [];

let imagesLoaded = 0;

const normalTotalFrames = 12;
const spellTotalFrames = 18;

const totalRequiredImages = (normalTotalFrames * 3) + spellTotalFrames + 2;

background.onload = () => imagesLoaded++;
blastImage.onload = () => imagesLoaded++;

for (let i = 0; i < Math.max(normalTotalFrames, spellTotalFrames); i++) {

    const frame = String(i).padStart(3, "0");

    if (i < normalTotalFrames) {
        let img = new Image();
        img.src = `Wraith_01_Idle_${frame}.png`;
        idleImages.push(img);
        img.onload = () => imagesLoaded++;

        let img2 = new Image();
        img2.src = `Wraith_01_Moving Forward_${frame}.png`;
        walkImages.push(img2);
        img2.onload = () => imagesLoaded++;

        let img3 = new Image();
        img3.src = `Wraith_01_Attack_${frame}.png`;
        attackImages.push(img3);
        img3.onload = () => imagesLoaded++;
    }

    if (i < spellTotalFrames) {
        let img4 = new Image();
        img4.src = `Wraith_01_Casting Spells_${frame}.png`;
        spellImages.push(img4);
        img4.onload = () => imagesLoaded++;
    }
}

// ==========================================
// USERNAME
// ==========================================
const overlay = document.getElementById("loginOverlay");
const input = document.getElementById("usernameInput");
const saveBtn = document.getElementById("saveBtn");
const display = document.getElementById("currentUser");

if (username) {
    overlay.style.display = "none";
    display.innerText = "Player: " + username;
}

saveBtn.onclick = () => {
    const value = input.value.trim();
    if (!value) return;

    username = value;
    localStorage.setItem("username", username);

    overlay.style.display = "none";
    display.innerText = "Player: " + username;
};

// ==========================================
// INPUT
// ==========================================
const keys = {};

window.addEventListener("keydown", (e) => keys[e.key] = true);
window.addEventListener("keyup", (e) => keys[e.key] = false);

// ==========================================
// SOCKET
// ==========================================
function setupSocket() {

    socket.on("currentPlayers", (players) => {

        console.log("I RECEIVED PLAYERS!", players);


        otherPlayers = {}; // IMPORTANT FIX

        Object.keys(players).forEach(id => {

            if (id === socket.id) {
                localPlayer = players[id];
                console.log("LOCAL PLAYER SET!", localPlayer);

                localPlayer.velocityY = 0;
                localPlayer.gameTicks = 0;
            } else {
                otherPlayers[id] = players[id];
            }

        });
    });

    socket.on("newPlayer", p => otherPlayers[p.id] = p);

    socket.on("playerMoved", p => {
        if (otherPlayers[p.id]) otherPlayers[p.id] = p;
    });

    socket.on("playerDisconnected", id => delete otherPlayers[id]);

    socket.on("user-joined", async (playerId) => {

        if (!localStream) return;

        console.log("Connecting voice to:", playerId);

        const peer = await createPeerConnection(playerId);

        const offer = await peer.createOffer();

        await peer.setLocalDescription(offer);

        socket.emit("webrtc-offer", {

            target: playerId,

            offer

        });

    });

    socket.on("webrtc-offer", async ({ sender, offer }) => {

        if (!localStream) return;

        console.log("Received offer from:", sender);

        const peer = await createPeerConnection(sender);

        await peer.setRemoteDescription(
            new RTCSessionDescription(offer)
        );

        const answer = await peer.createAnswer();

        await peer.setLocalDescription(answer);

        socket.emit("webrtc-answer", {

            target: sender,

            answer

        });

    });

    socket.on("webrtc-answer", async ({ sender, answer }) => {

        const peer = peerConnections[sender];

        if (!peer) return;

        console.log("Received answer from:", sender);

        await peer.setRemoteDescription(
            new RTCSessionDescription(answer)
        );

    });

    socket.on("webrtc-ice-candidate", async ({ sender, candidate }) => {

        const peer = peerConnections[sender];

        if (!peer) return;

        try {

            await peer.addIceCandidate(
                new RTCIceCandidate(candidate)
            );

        } catch (err) {

            console.error(err);

        }

    });

    socket.on("private-room-created", (roomCode) => {

        console.log("PRIVATE ROOM:", roomCode);

    });
}

// ==========================================
// START GAME
// ==========================================
window.startPublicTraining = async function () {

    gameState = "publicZone";

    canvas.style.display = "block";
    document.getElementById("leaveArenaBtn").style.display = "block";

    await setupVoice();

    socket = io();

    setupSocket();

    socket.on("connect", () => {

        console.log("connected:", socket.id);

        socket.emit("set-username", username || "Player");

        socket.emit("join-room", "public-training");

        socket.emit("request-current-players");

    });

};


window.startPrivateMatch = function () {

    if (!socket) {

        socket = io();

        setupSocket();

    }

    socket.emit("create-private-room");

};

window.joinPrivateMatch = function () {

    const roomCode = prompt("Enter Room Code");

    if (!roomCode) return;

    if (!socket) {

        socket = io();

        setupSocket();

    }

    socket.emit("join-private-room", roomCode.toUpperCase());

};
// ==========================================
// SERVER UPDATE
// ==========================================
function sendUpdate() {

    if (!socket || !localPlayer) return;

    socket.emit("playerMovement", localPlayer);
}

// ==========================================
// GAME LOOP
// ==========================================
function loop() {

    requestAnimationFrame(loop);

    if (gameState !== "publicZone") return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!socket) return;

    if (localPlayer) {

        localPlayer.isMoving = false;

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

        if ((keys.w || keys.ArrowUp || keys[" "]) && !localPlayer.isJumping) {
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

        sendUpdate();
    }

    if (imagesLoaded >= totalRequiredImages && localPlayer) {

        ctx.drawImage(background, 0, 0, canvas.width, canvas.height);

        // LOCAL PLAYER
        ctx.save();

        if (localPlayer.facingDirection === -1) {
            ctx.translate(localPlayer.x + spriteWidth / 2, localPlayer.y + spriteHeight / 2);
            ctx.scale(-1, 1);
            ctx.translate(-(localPlayer.x + spriteWidth / 2), -(localPlayer.y + spriteHeight / 2));
        }

        ctx.drawImage(
            idleImages[0],
            localPlayer.x,
            localPlayer.y,
            spriteWidth,
            spriteHeight
        );

        ctx.restore();

        ctx.fillStyle = "white";
        ctx.font = "14px Arial";
        ctx.textAlign = "center";

        ctx.fillText(
            localPlayer.username || username,
            localPlayer.x + spriteWidth / 2,
            localPlayer.y - 10
        );

        // OTHER PLAYERS
        Object.values(otherPlayers).forEach(p => {
            ctx.save();

            if (p.facingDirection === -1) {
                ctx.translate(p.x + spriteWidth / 2, p.y + spriteHeight / 2);
                ctx.scale(-1, 1);
                ctx.translate(-(p.x + spriteWidth / 2), -(p.y + spriteHeight / 2));
            }

            ctx.drawImage(
                idleImages[0],
                p.x,
                p.y,
                spriteWidth,
                spriteHeight
            );

            ctx.restore();

            ctx.fillStyle = "white";
            ctx.font = "14px Arial";
            ctx.textAlign = "center";

            ctx.fillText(
                p.username || "Player",
                p.x + spriteWidth / 2,
                p.y - 10
            );
        });
    }
}

loop();


// ==========================================
// VOICE CHAT
// ==========================================



async function setupVoice() {

    try {

        localStream = await navigator.mediaDevices.getUserMedia({
            audio: true
        });

        console.log("Microphone connected");

    } catch (err) {

        console.log(err);

    }

}

async function createPeerConnection(playerId) {

    const peer = new RTCPeerConnection({

        iceServers: [
            {
                urls: "stun:stun.l.google.com:19302"
            }
        ]

    });

    peerConnections[playerId] = peer;

    // Send our microphone
    localStream.getTracks().forEach(track => {
        peer.addTrack(track, localStream);
    });

    // When we receive audio
    peer.ontrack = (event) => {

        const audio = new Audio();

        audio.srcObject = event.streams[0];

        audio.play();

    };

    // ICE Candidates
    peer.onicecandidate = (event) => {

        if (event.candidate) {

            socket.emit("webrtc-ice-candidate", {

                target: playerId,

                candidate: event.candidate

            });

        }

    };

    return peer;

}

function disconnectVoice() {

    Object.values(peerConnections).forEach(peer => {
        peer.close();
    });

    for (const id in peerConnections) {
        delete peerConnections[id];
    }

    if (socket) {

        socket.disconnect();

        socket = null;

    }

    if (localStream) {

        localStream.getTracks().forEach(track => track.stop());

        localStream = null;

    }

}
