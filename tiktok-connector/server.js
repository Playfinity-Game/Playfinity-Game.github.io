import http from "node:http";
import { readFile } from "node:fs/promises";
import { randomBytes, createHash } from "node:crypto";
import { TikTokLiveConnection, WebcastEvent } from "tiktok-live-connector";
import { WebSocketServer, WebSocket } from "ws";
import { createAdminAuth } from "./troll-admin-auth.js";

const PORT = Number(process.env.PORT || 3000);
const allowedOrigins = new Set(
  (process.env.ALLOWED_ORIGINS || "https://playfinity-game.github.io")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
);

const sessions = new Map();

const activePlayers = new Map();
const PLAYER_GAMES = new Set(["menu","fivex","wordfinity","wordchaos","playduko","megasize","hangmann","guessmoji","guesswhat","lastchat","battle"]);
const PLAYER_TROLL_ACTIONS = new Set(["shake","confetti","glitch","fog","invert","pixel","spin","ice","static","googly","frog","skeleton","ghost","rocket","cat","dog","penguin","monkey","shark","banana","duck","pizza","ufo","robot","chicken","lightning","potato","koala","elite","fire","blackangel","washer"]);
const STREAMER_TROLL_ACTIONS = new Set(["shake","confetti","glitch","fog","invert","pixel","spin","ice","static","googly","frog","skeleton","ghost","rocket","cat","dog","penguin","monkey","shark","banana","duck","pizza","ufo","robot","chicken","lightning","potato","koala","elite","fire","albo","blackangel"]);
const battleRooms = new Map();
const playerBattle = new Map();
const BATTLE_GAMES = new Set(["fivex","wordfinity","hangmann"]);
function battleForPlayer(player) { const code=playerBattle.get(player.id); return code ? battleRooms.get(code) || null : null; }
function battlePublic(room, player) { const you=player.streamerUsername?.toLowerCase()===room.host.username.toLowerCase()?"host":"guest";const own=room.hangmannTeams?.[you];const opponent=room.hangmannTeams?.[you==="host"?"guest":"host"];const secret=room.secretTarget||"";const ownProgress=room.playerStates?.[you]||null;const opponentProgress=room.playerStates?.[you==="host"?"guest":"host"]||null;const opponentBestRank=room.game==="wordfinity"&&Array.isArray(opponentProgress?.guesses)&&opponentProgress.guesses.length?Math.min(...opponentProgress.guesses.map(g=>Number(g.rank)||Infinity)):null;const ownBestRank=room.game==="wordfinity"&&Array.isArray(ownProgress?.guesses)&&ownProgress.guesses.length?Math.min(...ownProgress.guesses.map(g=>Number(g.rank)||Infinity)):null;const myCategory=room.game==="wordfinity"&&ownBestRank!==null&&ownBestRank<=500?room.category||null:null;const myFirstLetter=room.game==="wordfinity"&&ownBestRank!==null&&ownBestRank<=10?Array.from(room.secretTarget||"")[0]?.toLocaleUpperCase("de-DE")||null:null;return { code:room.code, game:room.game, status:room.status, targetWord:room.game==="fivex"&&room.status==="running"?room.targetWord:null, revealWord:room.roundEnded?(room.game==="fivex"?room.targetWord:room.secretTarget)||null:null, nextRoundStarting:!!room.nextRoundStarting, category:null, myBestRank:room.game==="wordfinity"?ownBestRank:null, myCategory, myFirstLetter, puzzleId:room.game==="wordfinity"?room.puzzleId||null:null, myGuesses:room.game==="wordfinity"?(ownProgress?.guesses||[]):[], opponentBestRank, hangmann:room.game==="hangmann"&&own?{pattern:Array.from(secret).map(ch=>room.roundEnded||own.guessed.includes(ch)?ch:"_").join(""),guessed:own.guessed,errors:own.errors,lost:own.lost,solved:own.solved,category:own.categoryShown?room.category:null,categoryShown:own.categoryShown,lastGuess:own.lastGuess||null,opponentAttemptsLeft:Math.max(0,10-Number(opponent?.errors||0)),roundEnded:!!room.roundEnded,revealWord:room.roundEnded?secret:null}:null, round:room.round||0, score:{host:room.score?.host||0,guest:room.score?.guest||0}, lastGuess:room.roundEnded?(room.lastGuess||null):(own?.lastGuess||ownProgress?.lastGuess||null), roundEnded:!!room.roundEnded, nextReady:{host:!!room.nextReady?.host,guest:!!room.nextReady?.guest}, rematchReady:{host:!!room.rematchReady?.host,guest:!!room.rematchReady?.guest}, host:{username:room.host.username}, guest:room.guest?{username:room.guest.username}:null, ready:{host:room.host.ready,guest:!!room.guest?.ready}, you }; }
function wordfinityNormalize(value){return String(value||"").normalize("NFC").replace(/[\s\u00a0]+/gu,"").toLocaleLowerCase("de-DE");}
async function loadBattleWordfinityPuzzle(room){
 const manifestResponse=await fetch("https://dinaj-1992.github.io/wordfinity-daten/puzzle-index.json",{cache:"no-store"});
 if(!manifestResponse.ok)throw new Error("Wordfinity-Rätselindex nicht erreichbar.");
 const manifest=await manifestResponse.json();
 const entries=Array.isArray(manifest)?manifest:manifest?.entries;
 if(!Array.isArray(entries)||!entries.length)throw new Error("Wordfinity-Rätselindex ist ungültig.");
 const candidates=entries.filter(e=>e?.zielwort_entfernt!==true&&Number.isInteger(Number(e?.id))&&Number(e.id)>0&&typeof e.datei==="string"&&e.datei.startsWith("raetsel/")&&typeof e.zielwort==="string"&&typeof e.kategorie==="string");
 for(let attempt=0;attempt<Math.min(12,candidates.length);attempt++){
  const entry=candidates[Math.floor(Math.random()*candidates.length)];
  const url="https://dinaj-1992.github.io/wordfinity-daten/"+entry.datei.split("/").map(encodeURIComponent).join("/");
  const response=await fetch(url,{cache:"no-store"});
  if(!response.ok)continue;
  const data=await response.json();
  if(Number(data?.id)!==Number(entry.id)||!Array.isArray(data.woerter)||data.woerter.length<10000||typeof data.woerter[0]!=="string"||!data.woerter.every(w=>typeof w==="string"&&/^\p{L}+$/u.test(w)))continue;
  const target=wordfinityNormalize(data.woerter[0]);
  if(target!==wordfinityNormalize(entry.zielwort)||data.kategorie!==entry.kategorie)continue;
  const ranks=new Map();data.woerter.forEach(word=>{const normalized=wordfinityNormalize(word);if(normalized&&!ranks.has(normalized))ranks.set(normalized,ranks.size+1);});
  room.secretTarget=target;room.wordRanks=ranks;room.extraRanks=new Map();room.playerStates={host:{guesses:[],lastGuess:null},guest:{guesses:[],lastGuess:null}};room.category=data.kategorie;room.puzzleId=Number(data.id);room.round=(room.round||0)+1;room.lastGuess=null;room.roundEnded=false;room.nextReady={host:false,guest:false};room.nextRoundStarting=false;room.status="running";
  sendBattleState(room);
  return;
 }
 throw new Error("Es konnte kein gültiges gemeinsames Wordfinity-Rätsel geladen werden.");
}
async function startNextBattleRound(room){
 if(room.nextRoundStarting||battleRooms.get(room.code)!==room||room.status==="finished"||!room.guest)return;
 room.nextRoundStarting=true;
 sendBattleState(room);
 if(room.nextRoundTimer){clearTimeout(room.nextRoundTimer);room.nextRoundTimer=null;}
 try{
  if(room.game==="fivex")await loadBattleFiveXPuzzle(room);
  else if(room.game==="wordfinity")await loadBattleWordfinityPuzzle(room);
  else if(room.game==="hangmann")await loadBattleHangmannPuzzle(room);
  else throw new Error("Unbekanntes Battle-Spiel.");
 }catch(error){
  room.nextRoundStarting=false;room.nextReady={host:false,guest:false};sendBattleState(room);
  const message="Nächste Runde fehlgeschlagen: "+error.message;
  battleError(room.host.player,message);
  battleError(room.guest.player,message);
 }
}
function scheduleNextBattleRound(room){
 if(room.nextRoundTimer)clearTimeout(room.nextRoundTimer);
 room.nextRoundTimer=setTimeout(async()=>{
  room.nextRoundTimer=null;
  if(battleRooms.get(room.code)!==room||room.status==="finished"||!room.guest)return;
  try{
   if(room.game==="fivex")await loadBattleFiveXPuzzle(room);
   else if(room.game==="wordfinity")await loadBattleWordfinityPuzzle(room);
   else if(room.game==="hangmann")await loadBattleHangmannPuzzle(room);
   else throw new Error("Unbekanntes Battle-Spiel.");
  }catch(error){
   const message="Nächste Runde fehlgeschlagen: "+error.message;
   battleError(room.host.player,message);
   battleError(room.guest.player,message);
  }
 },10000);
}
function finishBattleRound(room, winner){
 if(room.status!=="running"||room.roundEnded)return;
 room.roundEnded=true;room.score[winner]++;
 room.lastGuess={...(room.lastGuess||{}),winner,correct:true,rank:1};
 sendBattleState(room);
 if(room.score[winner]>=5){room.status="finished";sendBattleState(room);return;}
 room.nextReady={host:false,guest:false};sendBattleState(room);
}
async function loadBattleFiveXPuzzle(room){
 const response=await fetch("https://raw.githubusercontent.com/Playfinity-Game/Playfinity-Game.github.io/main/data/fivex-words.json",{cache:"no-store"});
 if(!response.ok)throw new Error("FIVE-X-Wortliste nicht erreichbar.");
 const words=await response.json();
 const pool=Array.isArray(words)?words.filter(word=>typeof word==="string"&&/^[A-ZÄÖÜẞ]{5}$/.test(word)):[];
 if(!pool.length)throw new Error("FIVE-X-Wortliste enthält keine gültigen Wörter.");
 room.targetWord=pool[Math.floor(Math.random()*pool.length)];room.playerStates={host:{guesses:[],lastGuess:null},guest:{guesses:[],lastGuess:null}};
 room.round=(room.round||0)+1;room.roundEnded=false;room.nextReady={host:false,guest:false};room.nextRoundStarting=false;room.lastGuess=null;room.status="running";
 sendBattleState(room);
}
function handleFiveXBattleGuess(player,message){
 const room=battleForPlayer(player);if(!room||room.game!=="fivex"||room.status!=="running"||room.roundEnded)return;
 const member=room.host.player===player?"host":room.guest?.player===player?"guest":null;if(!member)return;
 const word=String(message.word||"").replace(/ß/g,"ẞ").toLocaleUpperCase("de-DE");
 if(!/^[A-ZÄÖÜẞ]{5}$/.test(word))return;
 const playerName=String(message.playerName||player.streamerUsername||player.name||"LIVE-Chat").slice(0,40);
 const guess={word,team:member,player:playerName,correct:word===room.targetWord};room.playerStates||={host:{guesses:[],lastGuess:null},guest:{guesses:[],lastGuess:null}};room.playerStates[member].lastGuess=guess;room.lastGuess=guess;
 if(word!==room.targetWord){sendBattleState(room);return;}
 room.roundEnded=true;room.score[member]++;
 room.lastGuess={word,team:member,player:playerName,winner:member,correct:true};
 sendBattleState(room);
 if(room.score[member]>=5){room.status="finished";sendBattleState(room);return;}
 room.nextReady={host:false,guest:false};sendBattleState(room);
}
function handleBattleGuess(player,message){
 const room=battleForPlayer(player);if(!room||room.game!=="wordfinity"||room.status!=="running"||room.roundEnded)return;
 const member=room.host.player===player?"host":room.guest?.player===player?"guest":null;if(!member)return;
 const word=wordfinityNormalize(message.word);if(!word||!/^\p{L}+$/u.test(word))return;
 let rank=room.wordRanks?.get(word);if(!rank){if(!room.extraRanks.has(word))room.extraRanks.set(word,room.wordRanks.size+room.extraRanks.size+1);rank=room.extraRanks.get(word);}
 const guess={word,rank,team:member,player:String(message.playerName||player.streamerUsername||player.name).slice(0,40),correct:rank===1};
 room.playerStates||={host:{guesses:[],lastGuess:null},guest:{guesses:[],lastGuess:null}};const own=room.playerStates[member];own.guesses.push(guess);own.lastGuess=guess;room.lastGuess=guess;
 if(rank===1){finishBattleRound(room,member);return;}
 sendBattleState(room);
}
function hangmannNormalize(value){return String(value||"").normalize("NFC").replace(/ß/g,"ẞ").toLocaleUpperCase("de-DE");}
async function loadBattleHangmannPuzzle(room){
 const response=await fetch("https://raw.githubusercontent.com/Playfinity-Game/Playfinity-Game.github.io/main/data/hangmann-nouns.json",{cache:"no-store"});
 if(!response.ok)throw new Error("Hangman-Wortliste nicht erreichbar.");
 const payload=await response.json();
 const words=Array.isArray(payload?.words)?payload.words.filter(item=>item&&typeof item.word==="string"&&typeof item.category==="string"&&/^\p{L}+$/u.test(item.word)): [];
 if(!words.length)throw new Error("Hangman-Wortliste enthält keine gültigen Wörter.");
 const chosen=words[Math.floor(Math.random()*words.length)];
 room.secretTarget=hangmannNormalize(chosen.word);room.category=chosen.category;room.round=(room.round||0)+1;room.roundEnded=false;room.nextReady={host:false,guest:false};room.nextRoundStarting=false;room.lastGuess=null;room.hangmannTeams={host:{guessed:[],errors:0,lost:false,solved:false,categoryShown:false,lastGuess:null},guest:{guessed:[],errors:0,lost:false,solved:false,categoryShown:false,lastGuess:null}};room.status="running";
 sendBattleState(room);
}
function scheduleNextHangmannRound(room){
 if(room.score.host>=5||room.score.guest>=5){room.status="finished";sendBattleState(room);return;}
 room.nextReady={host:false,guest:false};sendBattleState(room);
}
function finishHangmannBattleRound(room,winner,playerName){
 if(room.roundEnded)return;room.roundEnded=true;
 if(winner){room.score[winner]++;room.lastGuess={winner,team:winner,player:String(playerName||"LIVE-Chat").slice(0,40),correct:true};}
 else room.lastGuess={winner:null,correct:false,allTeamsFailed:true};
 sendBattleState(room);scheduleNextHangmannRound(room);
}
function handleHangmannBattleGuess(player,message){
 const room=battleForPlayer(player);if(!room||room.game!=="hangmann"||room.status!=="running"||room.roundEnded)return;
 const member=room.host.player===player?"host":room.guest?.player===player?"guest":null;if(!member)return;
 const team=room.hangmannTeams?.[member];if(!team||team.lost||team.solved)return;
 const playerName=String(message.playerName||player.streamerUsername||player.name||"LIVE-Chat").slice(0,40);
 if(message.action==="hangmann-hint"){team.categoryShown=true;team.lastGuess={hint:true};sendBattleState(room);return;}
 if(message.action==="hangmann-word"){
  const word=hangmannNormalize(message.word);if(!word||!/^\p{L}+$/u.test(word))return;
  if(word===room.secretTarget){team.solved=true;finishHangmannBattleRound(room,member,playerName);return;}
  team.lastGuess={team:member,player:playerName,word,correct:false};room.lastGuess=team.lastGuess;sendBattleState(room);return;
 }
 const letter=hangmannNormalize(message.letter);if(!/^\p{L}$/u.test(letter)||team.guessed.includes(letter))return;
 team.guessed.push(letter);
 if(room.secretTarget.includes(letter)){
  const unique=[...new Set(Array.from(room.secretTarget))];
  if(unique.every(ch=>team.guessed.includes(ch))){team.solved=true;finishHangmannBattleRound(room,member,playerName);return;}
 }else{
  team.errors++;if(team.errors>=10)team.lost=true;
 }
 team.lastGuess={team:member,player:playerName,letter,correct:room.secretTarget.includes(letter)};room.lastGuess=team.lastGuess;
 if(team.lost){finishHangmannBattleRound(room,member==="host"?"guest":"host",playerName);return;}
 sendBattleState(room);
}
function broadcastBattleLobbies() {
 const now=Date.now();
 const lobbies=[...battleRooms.values()]
  .filter(room=>room.status==="waiting"&&!room.guest&&room.host.player.socket.readyState===WebSocket.OPEN&&room.host.player.active&&now-room.host.player.lastSeenAt<=60000)
  .map(room=>({code:room.code,username:room.host.username,game:room.game,createdAt:room.createdAt}));
 const payload=JSON.stringify({type:"battle-lobbies",lobbies});
 for(const player of activePlayers.values())if(player.socket.readyState===WebSocket.OPEN)player.socket.send(payload);
}
function sendBattleState(room) { for (const member of [room.host,room.guest].filter(Boolean)) if(member.player.socket.readyState===WebSocket.OPEN) member.player.socket.send(JSON.stringify({type:"battle-state",battle:battlePublic(room,member.player)})); broadcastBattleLobbies(); }
function battleError(player,message){ if(player.socket.readyState===WebSocket.OPEN)player.socket.send(JSON.stringify({type:"battle-error",message})); }
function battleJoinResponse(player,status,message){if(player?.socket?.readyState===WebSocket.OPEN)player.socket.send(JSON.stringify({type:"battle-join-response",status,message}));}
function removeBattlePlayer(player,notice="Battle verlassen.") {
 const room=battleForPlayer(player);if(!room)return;const isHost=room.host.player===player;
 if(isHost){const pendingGuest=room.pendingGuest;room.pendingGuest=null;battleRooms.delete(room.code);playerBattle.delete(player.id);if(pendingGuest)battleJoinResponse(pendingGuest.player,"cancelled","Die Battle-Lobby wurde geschlossen.");if(room.guest){playerBattle.delete(room.guest.player.id);if(room.guest.player.socket.readyState===WebSocket.OPEN)room.guest.player.socket.send(JSON.stringify({type:"battle-left",message:"Der Gegner hat das Battle verlassen."}));}}
 else {playerBattle.delete(player.id);room.guest=null;room.status="waiting";room.host.ready=false;sendBattleState(room);}
 if(player.socket.readyState===WebSocket.OPEN)player.socket.send(JSON.stringify({type:"battle-left",message:notice}));broadcastBattleLobbies();
}
function handleBattleMessage(player,message) {
 const action=String(message.action||"");const username=player.streamerUsername;
 if(!username||!player.active||Date.now()-player.lastSeenAt>60000){battleError(player,"Du musst mit deinem LIVE-Streamer-Konto verbunden sein, um ein Battle zu starten.");return;}
 if(action==="create"){
  if(battleForPlayer(player)){battleError(player,"Du bist bereits in einem Battle.");return;}
  const game=String(message.game||"");if(!BATTLE_GAMES.has(game)){battleError(player,"Dieses Spiel wird in der Battle Arena nicht unterstützt.");return;}
  let code;do{code=randomBytes(4).toString("hex").slice(0,6).toUpperCase();}while(battleRooms.has(code));
  const room={code,game,status:"waiting",targetWord:null,host:{username,player,ready:false},guest:null,pendingGuest:null,declined:new Map(),createdAt:Date.now(),score:{host:0,guest:0},nextReady:{host:false,guest:false},rematchReady:{host:false,guest:false},round:0};
  battleRooms.set(code,room);playerBattle.set(player.id,code);sendBattleState(room);return;
 }
 if(action==="request-join"){
  if(battleForPlayer(player)){battleError(player,"Du bist bereits in einem Battle.");return;}
  if([...battleRooms.values()].some(room=>room.pendingGuest?.player===player)){battleError(player,"Du hast bereits eine offene Beitrittsanfrage.");return;}
  const code=String(message.code||"").toUpperCase();const room=battleRooms.get(code);
  if(!room||room.status!=="waiting"||room.guest||!room.host.player.active||Date.now()-room.host.player.lastSeenAt>60000){battleError(player,"Diese Battle-Lobby ist nicht mehr verfügbar.");broadcastBattleLobbies();return;}
  if(room.host.username.toLowerCase()===username.toLowerCase()){battleError(player,"Du kannst deiner eigenen Battle-Lobby nicht beitreten.");return;}
  if(room.pendingGuest){battleError(player,"Für diese Lobby liegt bereits eine Beitrittsanfrage vor.");return;}
  if((room.declined?.get(username.toLowerCase())||0)>Date.now()){battleError(player,"Bitte warte noch etwas, bevor du diesen Streamer erneut anfragst.");return;}
  const pending={username,player,createdAt:Date.now()};room.pendingGuest=pending;
  if(room.host.player.socket.readyState===WebSocket.OPEN)room.host.player.socket.send(JSON.stringify({type:"battle-join-request",request:{code,username}}));
  if(player.socket.readyState===WebSocket.OPEN)player.socket.send(JSON.stringify({type:"battle-join-response",status:"pending",message:"Anfrage gesendet. Warte auf die Bestätigung des Streamers."}));
  const expiry=setTimeout(()=>{if(room.pendingGuest===pending){room.pendingGuest=null;battleJoinResponse(player,"expired","Die Beitrittsanfrage ist abgelaufen.");if(room.host.player.socket.readyState===WebSocket.OPEN)room.host.player.socket.send(JSON.stringify({type:"battle-join-cancelled",code:room.code,message:"Die Beitrittsanfrage ist abgelaufen."}));broadcastBattleLobbies();}},45000);expiry.unref?.();
  broadcastBattleLobbies();return;
 }
 if(action==="respond-join"){
  const room=battleRooms.get(String(message.code||"").toUpperCase());
  if(!room||room.host.player!==player||!room.pendingGuest){battleError(player,"Es liegt keine passende Beitrittsanfrage vor.");return;}
  const pending=room.pendingGuest;room.pendingGuest=null;
  if(message.accept===true){
   if(pending.player.socket.readyState!==WebSocket.OPEN||!pending.player.active||Date.now()-pending.player.lastSeenAt>60000||battleForPlayer(pending.player)){battleJoinResponse(pending.player,"expired","Der Streamer ist nicht mehr verfügbar.");broadcastBattleLobbies();return;}
   room.guest={username:pending.username,player:pending.player,ready:false};playerBattle.set(pending.player.id,room.code);
   battleJoinResponse(pending.player,"accepted","Beitritt bestätigt. Viel Erfolg im Battle!");
   sendBattleState(room);return;
  }
  room.declined ||= new Map();room.declined.set(pending.username.toLowerCase(),Date.now()+60000);
  battleJoinResponse(pending.player,"rejected","Der Streamer hat die Anfrage abgelehnt. Du kannst es in einer Minute erneut versuchen.");battleJoinResponse(player,"rejected","Beitrittsanfrage abgelehnt.");broadcastBattleLobbies();return;
 }
 if(action==="rematch-ready"){const room=battleForPlayer(player);if(!room||room.status!=="finished"||!room.guest){battleError(player,"Eine Revanche ist aktuell nicht möglich.");return;}const member=room.host.player===player?"host":room.guest.player===player?"guest":null;if(!member)return;room.rematchReady||={host:false,guest:false};room.rematchReady[member]=true;sendBattleState(room);if(room.rematchReady.host&&room.rematchReady.guest){if(room.nextRoundTimer){clearTimeout(room.nextRoundTimer);room.nextRoundTimer=null;}room.score={host:0,guest:0};room.round=0;room.targetWord=null;room.secretTarget=null;room.wordRanks=null;room.extraRanks=null;room.category=null;room.puzzleId=null;room.playerStates=null;room.hangmannTeams=null;room.lastGuess=null;room.roundEnded=false;room.nextReady={host:false,guest:false};room.nextRoundStarting=false;room.rematchReady={host:false,guest:false};room.host.ready=false;room.guest.ready=false;room.status="waiting";sendBattleState(room);}return;}
 if(action==="next-ready"){const room=battleForPlayer(player);if(!room||room.status!=="running"||!room.roundEnded||room.score.host>=5||room.score.guest>=5||!room.guest||room.nextRoundStarting){battleError(player,"Aktuell kann keine nächste Runde vorbereitet werden.");return;}const member=room.host.player===player?"host":room.guest.player===player?"guest":null;if(!member)return;room.nextReady||={host:false,guest:false};if(room.nextReady[member])return;room.nextReady[member]=true;sendBattleState(room);if(room.nextReady.host&&room.nextReady.guest)startNextBattleRound(room);return;}
 if(action==="ready"){const room=battleForPlayer(player);if(!room){battleError(player,"Du bist in keinem Battle.");return;}if(room.status==="running"){battleError(player,"Das gemeinsame Rätsel läuft bereits.");return;}const member=room.host.player===player?room.host:room.guest?.player===player?room.guest:null;if(!member){battleError(player,"Du gehörst nicht zu diesem Battle.");return;}member.ready=message.ready===true;room.status=room.guest&&room.host.ready&&room.guest.ready?"ready":"waiting";sendBattleState(room);return;}
 if(action==="start"){const room=battleForPlayer(player);if(!room||room.host.player!==player){battleError(player,"Nur der erstellende Streamer darf das gemeinsame Rätsel starten.");return;}if(room.status!=="ready"||!room.guest||!room.host.ready||!room.guest.ready){battleError(player,"Beide Streamer müssen zuerst READY sein.");return;}if(room.game==="wordfinity"){loadBattleWordfinityPuzzle(room).catch(error=>{room.status="ready";battleError(room.host.player,"Wordfinity konnte nicht vorbereitet werden: "+error.message);battleError(room.guest.player,"Wordfinity konnte nicht vorbereitet werden: "+error.message);});return;}if(room.game==="hangmann"){loadBattleHangmannPuzzle(room).catch(error=>{room.status="ready";battleError(room.host.player,"Hangman konnte nicht vorbereitet werden: "+error.message);battleError(room.guest.player,"Hangman konnte nicht vorbereitet werden: "+error.message);});return;}if(room.game!=="fivex"){battleError(player,"Dieses Battle-Spiel wird noch vorbereitet.");return;}const target=String(message.targetWord||"").toUpperCase();if(!/^[A-ZÄÖÜẞ]{5}$/.test(target)){battleError(player,"Das gemeinsame FIVE-X-Zielwort ist ungültig.");return;}room.targetWord=target;room.status="running";sendBattleState(room);return;}
 if(action==="guess-fivex"){handleFiveXBattleGuess(player,message);return;}if(action==="guess"){handleBattleGuess(player,message);return;}if(action==="hangmann-letter"||action==="hangmann-word"||action==="hangmann-hint"){handleHangmannBattleGuess(player,message);return;}if(action==="leave"){removeBattlePlayer(player);return;}
}
function liveStreamerSnapshot() {
  const now = Date.now();
  const byStreamer = new Map();
  for (const [id, player] of activePlayers) {
    if (player.socket.readyState !== WebSocket.OPEN || now - player.lastSeenAt > 60_000) { activePlayers.delete(id); continue; }
    if (!player.active || !player.streamerUsername) continue;
    const key = player.streamerUsername.toLowerCase();
    const previous = byStreamer.get(key);
    if (!previous || (player.game !== "menu" && previous.game === "menu") || player.lastSeenAt > previous.lastSeenAt) byStreamer.set(key, { username: player.streamerUsername, game: player.game, lastSeenAt: player.lastSeenAt });
  }
  return [...byStreamer.values()].sort((a,b)=>a.username.localeCompare(b.username));
}
function broadcastStreamerList() {
  const payload = JSON.stringify({ type: "streamer-list", streamers: liveStreamerSnapshot() });
  for (const client of websocketServer.clients) if (client.readyState === WebSocket.OPEN) client.send(payload);
}

function playerSnapshot() {
  const now = Date.now();
  for (const [id, player] of activePlayers) {
    if (player.socket.readyState !== WebSocket.OPEN || now - player.lastSeenAt > 10 * 60_000) activePlayers.delete(id);
    else if (now - player.lastSeenAt > 60_000) player.active = false;
  }
  return [...activePlayers.values()].filter(p => p.game !== 'menu').map(p => ({
    playerId:p.id, name:p.name, streamerUsername:p.streamerUsername || null, game:p.game,
    platform:p.platform || "browser", active:p.active, connectedAt:p.connectedAt,
    lastSeenAt:p.lastSeenAt, solution:p.solution || ""
  }));
}

const sessionsByUsername = new Map();
const requestBuckets = new Map();

// Twitch OAuth + EventSub Chat. Tokens bleiben serverseitig und werden nie an den Browser ausgegeben.
const twitchAccounts = new Map();
const twitchOAuthStates = new Map();
function twitchConfigured() {
  return Boolean(process.env.TWITCH_CLIENT_ID && process.env.TWITCH_CLIENT_SECRET);
}
async function twitchApi(path, account, body) {
  const response = await fetch("https://api.twitch.tv/helix/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Client-Id": process.env.TWITCH_CLIENT_ID,
      "Authorization": "Bearer " + account.accessToken,
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error("Twitch API " + response.status + ": " + (data.message || "Anfrage fehlgeschlagen"));
  return data;
}
async function twitchViewerFollowsChannel(account, viewerId) {
  if (!account.followersOnly) return true;
  if (!viewerId || !account.scopes?.includes("moderator:read:followers")) return false;
  const now = Date.now();
  const cached = account.followerCache.get(viewerId);
  if (cached && cached.expiresAt > now) return cached.isFollower;
  const query = new URLSearchParams({ broadcaster_id: account.userId, user_id: viewerId });
  const data = await twitchApi("channels/followers?" + query.toString(), account);
  const isFollower = Array.isArray(data.data) && data.data.some(item => String(item.user_id) === String(viewerId));
  account.followerCache.set(viewerId, { isFollower, expiresAt: now + 60_000 });
  return isFollower;
}
async function subscribeTwitchChat(account, sessionId) {
  await twitchApi("eventsub/subscriptions", account, {
    type: "channel.chat.message", version: "1",
    condition: { broadcaster_user_id: account.userId, user_id: account.userId },
    transport: { method: "websocket", session_id: sessionId }
  });
  account.subscribed = true;
  console.log("[Twitch] @" + account.username + ": EventSub-Chat abonniert.");
}
function scheduleTwitchRefresh(account) {
  clearTimeout(account.refreshTimer);
  const delay = Math.max(30_000, account.expiresAt - Date.now() - 60_000);
  account.refreshTimer = setTimeout(async () => {
    try {
      const response = await fetch("https://id.twitch.tv/oauth2/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token", refresh_token: account.refreshToken,
          client_id: process.env.TWITCH_CLIENT_ID, client_secret: process.env.TWITCH_CLIENT_SECRET
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Token konnte nicht erneuert werden.");
      account.accessToken = data.access_token;
      account.refreshToken = data.refresh_token || account.refreshToken;
      account.expiresAt = Date.now() + Number(data.expires_in || 14400) * 1000;
      account.subscribed = false;
      try { account.eventSocket?.close(1000, "Twitch-Token wird erneuert"); } catch {}
      startTwitchEventSocket(account);
      scheduleTwitchRefresh(account);
    } catch (error) {
      console.error("[Twitch] Token-Erneuerung für @" + account.username + " fehlgeschlagen:", error.message);
      for (const client of account.clients.values()) if (client?.readyState === WebSocket.OPEN) client.send(JSON.stringify({ type: "connector_error", message: "Twitch-Anmeldung abgelaufen. Bitte erneut verbinden." }));
    }
  }, delay);
  account.refreshTimer.unref?.();
}
function startTwitchEventSocket(account, reconnectUrl = "wss://eventsub.wss.twitch.tv/ws") {
  const socket = new WebSocket(reconnectUrl);
  account.eventSocket = socket;
  socket.on("message", async raw => {
    let message; try { message = JSON.parse(String(raw)); } catch { return; }
    const type = message.metadata?.message_type;
    if (type === "session_welcome") {
      account.eventSessionId = message.payload?.session?.id || null;
      if (!account.subscribed && account.eventSessionId) {
        try { await subscribeTwitchChat(account, account.eventSessionId); }
        catch (error) { console.error("[Twitch] EventSub-Abo für @" + account.username + " fehlgeschlagen:", error.message); }
      }
      for (const client of account.clients.values()) if (client?.readyState === WebSocket.OPEN) client.send(JSON.stringify({ type: "connected", streamer: account.username }));
      broadcastToStreamSources(account.username, { type: "chat-status", connected: true, platform: "twitch" });
      return;
    }
    if (type === "session_reconnect") {
      const url = message.payload?.session?.reconnect_url;
      if (url) startTwitchEventSocket(account, url);
      return;
    }
    if (type === "notification" && message.payload?.subscription?.type === "channel.chat.message") {
      const event = message.payload.event || {};
      if (account.followersOnly) {
        try {
          const isFollower = await twitchViewerFollowsChannel(account, event.chatter_user_id);
          if (!isFollower) {
            console.log("[TwitchFollowerGate] @" + account.username + ": Chat von nicht bestätigtem Follower blockiert.");
            return;
          }
        } catch (error) {
          console.warn("[TwitchFollowerGate] @" + account.username + ": Follow-Status konnte nicht geprüft werden; Nachricht wird blockiert:", error.message);
          return;
        }
      }
      const payload = {
        type: "chat",
        user: { username: event.chatter_user_login, nickname: event.chatter_user_name }
      };
      payload.user.username = event.chatter_user_login || "unknown";
      payload.user.nickname = event.chatter_user_name || event.chatter_user_login || "Zuschauer";
      payload.comment = String(event.message?.text || "").trim();
      if (!payload.comment) return;
      const outgoing = JSON.stringify({ ...payload, streamer: account.username, receivedAt: new Date().toISOString() });
      for (const client of account.clients.values()) if (client?.readyState === WebSocket.OPEN) client.send(outgoing);
      broadcastToStreamSources(account.username, payload);
      console.log("[TwitchChat] @" + account.username + ": Nachricht von @" + payload.user.username);
      return;
    }
    if (type === "revocation") {
      console.warn("[Twitch] EventSub-Abo für @" + account.username + " wurde widerrufen.");
    }
  });
  socket.on("close", () => {
    if (account.eventSocket !== socket) return;
    account.eventSocket = null;
    broadcastToStreamSources(account.username, { type: "chat-status", connected: false, platform: "twitch" });
  });
  socket.on("error", error => console.error("[Twitch] EventSub-WebSocket:", error.message));
}
function twitchAccountFor(username) {
  return twitchAccounts.get(String(username || "").toLowerCase()) || null;
}


const ADMIN_COOKIE = "__Host-playfinity-admin";
let adminAuth = null;
try { adminAuth = createAdminAuth(); }
catch (error) { console.warn(String(error?.message || "Admin auth is not configured.")); }

function adminOriginAllowed(request) {
  const origin = request.headers.origin;
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = request.headers.host;
    const forwardedProto = String(request.headers["x-forwarded-proto"] || "").split(",")[0].trim();
    const protocol = forwardedProto || (request.socket.encrypted ? "https" : "http");
    return Boolean(host && parsed.host === host && parsed.protocol === protocol + ":");
  } catch { return false; }
}
function readAdminCookie(request) {
  for (const part of (request.headers.cookie || "").split(";")) {
    const separator = part.indexOf("=");
    if (separator >= 0 && part.slice(0, separator).trim() === ADMIN_COOKIE) return part.slice(separator + 1).trim();
  }
  return "";
}
async function readAdminBody(request) {
  let raw = "";
  for await (const chunk of request) {
    raw += chunk;
    if (Buffer.byteLength(raw, "utf8") > 2048) return null;
  }
  try { const body = JSON.parse(raw || "{}"); return body && typeof body === "object" && !Array.isArray(body) ? body : null; }
  catch { return null; }
}
function adminAuthenticated(request) {
  const token = readAdminCookie(request);
  return Boolean(adminAuth && adminAuth.authenticate(token));
}

function sendJson(response, status, body, extraHeaders = {}) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...extraHeaders
  });
  response.end(JSON.stringify(body));
}

function originAllowed(request) {
  const origin = request.headers.origin;
  if (!origin || origin === "null") return false;
  try {
    const normalizedOrigin = new URL(origin).origin;
    const configuredOrigins = [...allowedOrigins].map(value => {
      try { return new URL(value).origin; } catch { return ""; }
    });
    // The public Playfinity site is always an approved origin. Normalize configured
    // values as well, so an accidental trailing slash cannot cause HTTP 403.
    return normalizedOrigin === "https://playfinity-game.github.io" || normalizedOrigin === "https://playfinity-game-github-io.onrender.com" || normalizedOrigin === "https://localhost" || configuredOrigins.includes(normalizedOrigin);
  } catch {
    return false;
  }
}

function normalizeUsername(value) {
  if (typeof value !== "string") return null;
  const username = value.trim().replace(/^@/, "").replace(/\/$/, "");
  if (!/^[A-Za-z0-9._]{2,24}$/.test(username)) return null;
  return username;
}
function normalizeClientId(value) {
  // Older clients without a clientId continue using the legacy shared session.
  if (value === undefined || value === null || value === "") return "default";
  return typeof value === "string" && /^[a-f0-9]{32}$/i.test(value) ? value.toLowerCase() : null;
}
function sessionKeyFor(username, clientId) {
  return username.toLowerCase() + "::" + clientId;
}

function allowRequest(request) {
  const key = request.socket.remoteAddress || "unknown";
  const now = Date.now();
  const bucket = requestBuckets.get(key) || { startedAt: now, count: 0 };
  if (now - bucket.startedAt > 60_000) {
    bucket.startedAt = now;
    bucket.count = 0;
  }
  bucket.count += 1;
  requestBuckets.set(key, bucket);
  return bucket.count <= 12;
}

function userSummary(user = {}) {
  // In current TikTok LIVE chat payloads, followInfo.followStatus is the
  // relationship value we can use. The sibling followStatus can be 0 even
  // when followInfo.followStatus is 1 or 2, so it must not take precedence.
  // isFollower/isFollowing are also not reliable here: the connector can
  // expose both as false while followInfo contains a positive status.
  const explicitFollower = user.isFollower === true || user.isFollowing === true;
  const rawFollowStatus = explicitFollower
    ? 1
    : (user.followInfo?.followStatus ?? user.followRole ?? user.followStatus ?? null);
  const followStatus = rawFollowStatus === 0 || rawFollowStatus === 1 || rawFollowStatus === 2 || rawFollowStatus === "0" || rawFollowStatus === "1" || rawFollowStatus === "2"
    ? Number(rawFollowStatus)
    : null;
  return {
    // Keep the immutable platform ID separate from the changeable TikTok handle.
    id: user.userId || user.id || null,
    username: user.uniqueId || user.displayId || null,
    nickname: user.nickname || user.displayName || null,
    followStatus
  };
}

function eventPayload(type, data = {}) {
  // TikTok payloads may contain identity fields in data.user while followRole/followInfo
  // remain on the outer event. Merge both shapes so follower status is not discarded.
  const user = userSummary({ ...data, ...(data.user && typeof data.user === "object" ? data.user : {}) });
  switch (type) {
    case "chat": {
      // Current TikTokLiveConnection payloads expose chat text as "content".
      // Keep "comment" as a compatibility fallback for older payload shapes.
      const comment = data.content ?? data.comment ?? data.data?.content ?? data.data?.comment ?? "";
      return { type, user, comment: String(comment).trim() };
    }
    case "gift":
      return {
        type,
        user,
        giftId: data.giftId ?? null,
        giftName: data.extendedGiftInfo?.name || data.giftDetails?.giftName || null,
        diamondCount: data.extendedGiftInfo?.diamond_count ?? data.diamondCount ?? null,
        repeatCount: data.repeatCount ?? 1,
        repeatEnd: data.repeatEnd ?? true
      };
    case "like":
      return {
        type,
        user,
        likeCount: data.likeCount ?? 1,
        totalLikeCount: data.totalLikeCount ?? null
      };
    case "follow":
    case "share":
    case "member":
      return { type, user };
    case "roomUser":
      return { type, viewerCount: data.viewerCount ?? null };
    default:
      return { type };
  }
}

function broadcast(session, payload) {
  const message = JSON.stringify({
    ...payload,
    streamer: session.username,
    receivedAt: new Date().toISOString()
  });
  let delivered = 0;
  for (const client of session.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
      delivered += 1;
    }
  }
  return delivered;
}

function broadcastToStreamSources(username, payload) {
  const message = JSON.stringify({
    ...payload,
    streamer: username,
    receivedAt: new Date().toISOString()
  });
  let delivered = 0;
  for (const source of streamSources.values()) {
    if (source.ownerUsername !== username || source.socket?.readyState !== WebSocket.OPEN) continue;
    try {
      source.socket.send(message);
      delivered += 1;
    } catch (error) {
      console.warn("[StreamSource] Chat konnte nicht an @" + username + " zugestellt werden:", error?.message || error);
    }
  }
  return delivered;
}

function attachTikTokListeners(session, connection) {
  const eventNames = [
    ["chat", WebcastEvent.CHAT],
    ["gift", WebcastEvent.GIFT],
    ["like", WebcastEvent.LIKE],
    ["follow", WebcastEvent.FOLLOW],
    ["share", WebcastEvent.SHARE],
    ["member", WebcastEvent.MEMBER],
    ["roomUser", WebcastEvent.ROOM_USER]
  ];

  for (const [name, eventName] of eventNames) {
    connection.on(eventName, (data) => {
      if (name === "roomUser" && Number.isFinite(Number(data?.viewerCount))) {
        session.viewerCount = Number(data.viewerCount);
      }
      const eventAt = new Date().toISOString();
      session.lastEventAt = eventAt;
      session.lastEventType = name;
      session.eventCounts[name] = (session.eventCounts[name] || 0) + 1;
      if (name === "chat") {
        session.chatEventsReceived += 1;
        session.lastChatAt = eventAt;
      }
      try {
        if (name === "chat" && session.followersOnly) {
          const rawUser = data?.user && typeof data.user === "object" ? data.user : {};
          const pick = (obj, key) => {
            const value = obj?.[key];
            return value === undefined ? "(missing)" : value === null ? null : (typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? value : "[object]");
          };
          console.log("[TikTokFollowerDiagnostic] @" + session.username + ": " + JSON.stringify({
            topLevelKeys: Object.keys(data || {}),
            nestedUserKeys: Object.keys(rawUser),
            followRole: pick(data, "followRole"),
            followStatus: pick(data, "followStatus"),
            followInfoStatus: pick(data?.followInfo, "followStatus"),
            nestedFollowRole: pick(rawUser, "followRole"),
            nestedFollowStatus: pick(rawUser, "followStatus"),
            nestedFollowInfoStatus: pick(rawUser?.followInfo, "followStatus"),
            isFollower: pick(data, "isFollower"),
            isFollowing: pick(data, "isFollowing"),
            nestedIsFollower: pick(rawUser, "isFollower"),
            nestedIsFollowing: pick(rawUser, "isFollowing")
          }));
        }
        const payload = eventPayload(name, data);
        // Only the TikTok account that owns this connected LIVE session gets the
        // streamer exception. A display name is never used for identity matching.
        const messageUsername = normalizeUsername(payload.user?.username || "");
        const isStreamer = name === "chat" && Boolean(messageUsername) &&
          messageUsername.toLowerCase() === session.username.toLowerCase();
        if (payload.user && typeof payload.user === "object") payload.user.isStreamer = isStreamer;
        const followStatus = payload.user?.followStatus;
        const followerVerified = followStatus === 1 || followStatus === 2;
        // Keep the follower gate fail-closed for viewers; only the connected
        // channel owner may play without following their own account.
        const allowChat = name !== "chat" || !session.followersOnly || isStreamer || followerVerified;
        if (name === "chat" && session.followersOnly && isStreamer) {
          console.log("[TikTokFollowerGate] @" + session.username + ": Eigene Streamer-Nachricht erkannt; Ausnahme erlaubt.");
        }
        // Apply the follower gate before forwarding to either chat clients or stream sources.
        const delivered = allowChat ? broadcast(session, payload) : 0;
        const streamDelivered = name === "chat" && allowChat ? broadcastToStreamSources(session.username, payload) : 0;
        if (name === "chat" && session.followersOnly && !followerVerified) {
          console.log(`[TikTokFollowerGate] @${session.username}: Chat von nicht verifiziertem/unknown Follower-Status blockiert.`);
        }
        if (name === "chat") {
          if (delivered > 0 || streamDelivered > 0) {
            session.chatEventsForwarded += 1;
            session.chatClientDeliveries += delivered;
            session.lastChatForwardedAt = eventAt;
          }
          const commentLength = payload.comment.length;
          const logLine = `[TikTokChat] @${session.username}: Chat-Nachricht empfangen (Textlänge: ${commentLength}, Chat-Clients: ${session.clients.size}, Streamquellen: ${streamDelivered}, Chat-Clients beliefert: ${delivered}).`;
          if (!commentLength) console.warn(logLine + " WARNUNG: Nachrichtentext leer oder unbekanntes TikTok-Payload-Format.");
          else if (!delivered && !streamDelivered) console.warn(logLine + (allowChat ? " FEHLER: Kein verbundener Chat-Client und keine Streamquelle zum Weiterleiten." : " INFO: Durch Follower-Schutz blockiert; keine Zustellung erwartet."));
          else console.log(logLine);
        }
      } catch (error) {
        console.error(`[TikTokChat] @${session.username}: Fehler beim Verarbeiten/Weiterleiten eines ${name}-Events:`, error?.stack || error?.message || error);
      }
    });
  }

  connection.on("error", (error) => {
    session.lastConnectorError = String(error?.message || "TikTok-Verbindung fehlgeschlagen").slice(0, 300);
    session.lastConnectorErrorAt = new Date().toISOString();
    console.error(`[TikTok] @${session.username}: Fehler im TikTok-Connector:`, error?.stack || error?.message || error);
    const errorPayload = {
      type: "connector_error",
      message: session.lastConnectorError
    };
    broadcast(session, errorPayload);
    broadcastToStreamSources(session.username, errorPayload);
  });
}

function scheduleIdleStop(session) {
  clearTimeout(session.idleTimer);
  session.idleTimer = setTimeout(() => {
    if (session.clients.size > 0) return;
    const hasStreamSource = [...streamSources.values()].some(source =>
      source.ownerUsername === session.username && source.socket?.readyState === WebSocket.OPEN
    );
    if (hasStreamSource) {
      // Eine aktive Streamquelle benötigt den TikTok-Upstream auch dann,
      // wenn der separate Browser-Chat-WebSocket kurzzeitig getrennt ist.
      scheduleIdleStop(session);
      return;
    }
    stopSession(session);
  }, 120_000);
  session.idleTimer.unref?.();
}

function stopSession(session) {
  if (!session || session.stopped) return;
  session.stopped = true;
  clearTimeout(session.idleTimer);
  sessions.delete(session.token);
  if (sessionsByUsername.get(session.sessionKey) === session.token) {
    sessionsByUsername.delete(session.sessionKey);
  }
  for (const client of session.clients) {
    if (client.readyState === WebSocket.OPEN) client.close(1000, "Session ended");
  }
  session.connection.disconnect().catch(() => {});
}

async function startSession(username, clientId = "default", followersOnly = false) {
  const sessionKey = sessionKeyFor(username, clientId);
  const existingToken = sessionsByUsername.get(sessionKey);
  const existing = existingToken && sessions.get(existingToken);
  if (existing && !existing.stopped) { existing.followersOnly = followersOnly === true; return existing; }

  const token = randomBytes(32).toString("hex");
  const connection = new TikTokLiveConnection(username, {
    processInitialData: false,
    fetchRoomInfoOnConnect: true
  });

  const session = {
    token,
    username,
    clientId,
    followersOnly: followersOnly === true,
    sessionKey,
    connection,
    clients: new Set(),
    stopped: false,
    idleTimer: null,
    viewerCount: null,
    lastEventAt: null,
    lastEventType: null,
    eventCounts: {},
    chatEventsReceived: 0,
    chatEventsForwarded: 0,
    chatClientDeliveries: 0,
    lastChatAt: null,
    lastChatForwardedAt: null,
    lastConnectorError: null,
    lastConnectorErrorAt: null
  };

  attachTikTokListeners(session, connection);

  await connection.connect();
  console.log(`[TikTok] @${username}: TikTok-LIVE-Verbindung erfolgreich aufgebaut; warte auf Chat-Events.`);
  sessions.set(token, session);
  sessionsByUsername.set(sessionKey, token);
  return session;
}


const usageStats = {
  day: new Date().toISOString().slice(0, 10),
  pageViews: 0, visitors: new Set(), totalPlayMs: 0, longestSessionMs: 0,
  sessions: new Map(), daily: new Map()
};
function getDailyUsage(day = new Date().toISOString().slice(0, 10)) {
  if (!usageStats.daily.has(day)) usageStats.daily.set(day, { pageViews: 0, visitors: new Set(), playMs: 0, longestSessionMs: 0 });
  return usageStats.daily.get(day);
}
function resetUsageDayIfNeeded() {
  usageStats.day = new Date().toISOString().slice(0, 10);
  getDailyUsage(usageStats.day);
}

async function readPersistentUsage() {
  const baseUrl = process.env.SUPABASE_URL;
  const apiKey = process.env.SUPABASE_ANON_KEY;
  if (!baseUrl || !apiKey) throw new Error("Supabase ist nicht konfiguriert.");
  const result = await fetch(baseUrl + "/rest/v1/rpc/get_playfinity_usage_metrics", {
    method: "POST", headers: { apikey: apiKey, authorization: "Bearer " + apiKey, "content-type": "application/json" }, body: JSON.stringify({ p_ingest_token: process.env.SUPABASE_INGEST_TOKEN })
  });
  if (!result.ok) throw new Error("Supabase metrics read failed: " + result.status);
  return result.json();
}
async function persistUsageEvent({ event, visitorId, elapsedMs, sessionTotalMs = 0 }) {
  const baseUrl = process.env.SUPABASE_URL;
  const apiKey = process.env.SUPABASE_ANON_KEY;
  if (!baseUrl || !apiKey) throw new Error("Supabase ist nicht konfiguriert.");
  const visitorHash = createHash("sha256").update(visitorId).digest("hex");
  const result = await fetch(baseUrl + "/rest/v1/rpc/ingest_playfinity_usage", {
    method: "POST",
    headers: { apikey: apiKey, authorization: "Bearer " + apiKey, "content-type": "application/json" },
    body: JSON.stringify({ p_event: event, p_visitor_hash: visitorHash, p_day: new Date().toISOString().slice(0, 10),
      p_elapsed_ms: Math.max(0, Math.min(45000, Number(elapsedMs) || 0)),
      p_session_total_ms: Math.max(0, Math.min(86400000, Number(sessionTotalMs) || 0)),
      p_ingest_token: process.env.SUPABASE_INGEST_TOKEN })
  });
  if (!result.ok) throw new Error("Supabase metrics write failed: " + result.status);
}
async function handleUsageMetrics(request, response) {
  if (request.method === "GET") {
    try {
      const data = await readPersistentUsage();
      const now = Date.now();
      for (const [id, session] of usageStats.sessions) if (now - session.lastSeenAt > 90000) usageStats.sessions.delete(id);
      const active = [...usageStats.sessions.values()].filter(session => session.active);
      const livePlayMs = active.reduce((sum, session) => sum + Math.max(0, Math.min(45000, now - session.lastSeenAt)), 0);
      const totalPlayMs = Number(data.total_play_ms || 0) + livePlayMs;
      const todayPlayMs = Number(data.today_play_ms || 0) + livePlayMs;
      const pageViews = Number(data.page_views || 0);
      const todayPageViews = Number(data.today_page_views || 0);
      const longestMs = Math.max(Number(data.longest_session_ms || 0), ...active.map(s => s.playMs + Math.max(0, Math.min(45000, now - s.lastSeenAt))), 0);
      const todayLongestMs = Math.max(Number(data.today_longest_session_ms || 0), ...active.map(s => s.playMs + Math.max(0, Math.min(45000, now - s.lastSeenAt))), 0);
      return sendJson(response, 200, { day: new Date().toISOString().slice(0, 10), pageViews, uniqueVisitors: Number(data.unique_visitors || 0),
        totalPlayMinutes: Math.round(totalPlayMs / 60000 * 10) / 10,
        averagePlayMinutesPerVisit: pageViews ? Math.round(totalPlayMs / pageViews / 60000 * 10) / 10 : 0,
        activeSessions: active.length, longestSessionMinutes: Math.round(longestMs / 60000 * 10) / 10,
        todayPageViews, todayUniqueVisitors: Number(data.today_unique_visitors || 0),
        todayPlayMinutes: Math.round(todayPlayMs / 60000 * 10) / 10,
        todayAveragePlayMinutesPerVisit: todayPageViews ? Math.round(todayPlayMs / todayPageViews / 60000 * 10) / 10 : 0,
        todayLongestSessionMinutes: Math.round(todayLongestMs / 60000 * 10) / 10, storage: "supabase", period: "all_time"
      }, { "access-control-allow-origin": "*", "cache-control": "no-store" });
    } catch (error) {
      console.error("[Metrics] Supabase read failed:", error?.message || error);
      return sendJson(response, 503, { error: "Statistiken sind momentan nicht verfügbar." }, { "access-control-allow-origin": "*" });
    }
  }
  if (!originAllowed(request)) return sendJson(response, 403, { error: "Origin not allowed" });
  if (request.method === "OPTIONS") {
    response.writeHead(204, { "access-control-allow-origin": request.headers.origin, "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "content-type", "access-control-max-age": "600", vary: "Origin" });
    return response.end();
  }
  if (request.method !== "POST") return sendJson(response, 405, { error: "Method not allowed" });
  let rawBody = "";
  request.on("data", chunk => { rawBody += chunk; if (rawBody.length > 2048) request.destroy(); });
  request.on("end", async () => {
    let body;
    try { body = JSON.parse(rawBody || "{}"); } catch { return sendJson(response, 400, { error: "Invalid JSON" }); }
    const { event, visitorId, sessionId, elapsedMs } = body;
    if (!["start", "heartbeat", "pause", "end"].includes(event) || typeof visitorId !== "string" || visitorId.length > 100 ||
        typeof sessionId !== "string" || sessionId.length > 100) return sendJson(response, 400, { error: "Invalid metrics event" });
    resetUsageDayIfNeeded();
    const now = Date.now();
    const elapsed = Number.isFinite(elapsedMs) ? Math.max(0, Math.min(45000, elapsedMs)) : 0;
    let sessionTotalMs = 0;
    if (event === "start") {
      usageStats.sessions.set(sessionId, { visitorId, startedAt: now, lastSeenAt: now, active: true, playMs: 0 });
    } else {
      const session = usageStats.sessions.get(sessionId);
      if (session) {
        if ((event === "heartbeat" && body.visible === true) || event === "pause" || event === "end") {
          session.playMs += elapsed; sessionTotalMs = session.playMs; session.active = event === "heartbeat";
        }
        session.lastSeenAt = now;
      }
    }
    for (const [id, session] of usageStats.sessions) if (now - session.lastSeenAt > 90000) usageStats.sessions.delete(id);
    try {
      if (event === "start" || ((event !== "heartbeat" || body.visible === true) && elapsed > 0)) {
        await persistUsageEvent({ event, visitorId, elapsedMs: event === "heartbeat" && body.visible !== true ? 0 : elapsed, sessionTotalMs });
      }
      return sendJson(response, 200, { ok: true, storage: "supabase" }, { "access-control-allow-origin": request.headers.origin, vary: "Origin" });
    } catch (error) {
      console.error("[Metrics] Supabase write failed:", error?.message || error);
      return sendJson(response, 503, { error: "Statistik konnte nicht dauerhaft gespeichert werden." }, { "access-control-allow-origin": request.headers.origin, vary: "Origin" });
    }
  });
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url || "/", "http://localhost");

  // Serve the stream shell from Render as a cache-independent fallback.
  // The game itself remains hosted on GitHub Pages.
  if ((url.pathname === "/stream" || url.pathname === "/stream/") && (request.method === "GET" || request.method === "HEAD")) {
    try {
      const html = await readFile(new URL("./stream.html", import.meta.url), "utf8");
      const page = html.replace('src="/?stream=1#menu"', 'src="https://playfinity-game.github.io/?stream=1#menu"');
      response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store, max-age=0" });
      return response.end(request.method === "HEAD" ? undefined : page);
    } catch (error) {
      console.error("[StreamPage] Could not serve stream shell:", error?.message || error);
      return sendJson(response, 500, { error: "Stream-Seite konnte nicht geladen werden." });
    }
  }

  if (url.pathname === "/api/metrics") return handleUsageMetrics(request, response);
  if (request.method === "GET" && url.pathname === "/api/twitch/auth") {
    if (!twitchConfigured()) return sendJson(response, 503, { error: "Twitch ist auf dem Server noch nicht konfiguriert." });
    const state = randomBytes(24).toString("hex");
    twitchOAuthStates.set(state, Date.now());
    for (const [key, created] of twitchOAuthStates) if (Date.now() - created > 10 * 60_000) twitchOAuthStates.delete(key);
    const redirectUri = process.env.TWITCH_REDIRECT_URI || "https://playfinity-game-github-io.onrender.com/api/twitch/callback";
    const params = new URLSearchParams({ client_id: process.env.TWITCH_CLIENT_ID, redirect_uri: redirectUri, response_type: "code", scope: "user:read:chat moderator:read:followers", state });
    response.writeHead(302, { Location: "https://id.twitch.tv/oauth2/authorize?" + params.toString(), "cache-control": "no-store" });
    return response.end();
  }
  if (request.method === "GET" && url.pathname === "/api/twitch/callback") {
    const state = url.searchParams.get("state") || "";
    if (!twitchOAuthStates.has(state) || Date.now() - twitchOAuthStates.get(state) > 10 * 60_000) return sendJson(response, 400, { error: "Twitch-Anmeldung abgelaufen. Bitte erneut versuchen." });
    twitchOAuthStates.delete(state);
    if (url.searchParams.has("error")) return sendJson(response, 400, { error: "Twitch-Anmeldung wurde abgebrochen." });
    try {
      const tokenResponse = await fetch("https://id.twitch.tv/oauth2/token", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: process.env.TWITCH_CLIENT_ID, client_secret: process.env.TWITCH_CLIENT_SECRET, code: url.searchParams.get("code") || "", grant_type: "authorization_code", redirect_uri: process.env.TWITCH_REDIRECT_URI || "https://playfinity-game-github-io.onrender.com/api/twitch/callback" })
      });
      const token = await tokenResponse.json();
      if (!tokenResponse.ok) throw new Error(token.message || "Token-Austausch fehlgeschlagen.");
      const profileResponse = await fetch("https://api.twitch.tv/helix/users", { headers: { "Client-Id": process.env.TWITCH_CLIENT_ID, "Authorization": "Bearer " + token.access_token } });
      const profile = await profileResponse.json();
      if (!profileResponse.ok || !profile.data?.[0]) throw new Error("Twitch-Konto konnte nicht gelesen werden.");
      const user = profile.data[0], username = String(user.login || "").toLowerCase();
      const previous = twitchAccounts.get(username);
      if (previous) { clearTimeout(previous.refreshTimer); try { previous.eventSocket?.close(); } catch {} }
      const account = { username, userId: user.id, displayName: String(user.display_name || user.login || username), profileImageUrl: String(user.profile_image_url || ''), accessToken: token.access_token, refreshToken: token.refresh_token, scopes: Array.isArray(token.scope) ? token.scope : [], followersOnly: false, followerCache: new Map(), expiresAt: Date.now() + Number(token.expires_in || 14400) * 1000, clients: new Map(), eventSocket: null, eventSessionId: null, subscribed: false, refreshTimer: null };
      twitchAccounts.set(username, account);
      startTwitchEventSocket(account);
      scheduleTwitchRefresh(account);
      console.log("[Twitch] @" + username + " hat PLAYFINITY autorisiert.");
      response.writeHead(302, { Location: "https://playfinity-game.github.io/?twitch=connected&username=" + encodeURIComponent(username), "cache-control": "no-store" });
      return response.end();
    } catch (error) {
      console.error("[Twitch OAuth] Callback fehlgeschlagen:", error.message);
      return sendJson(response, 502, { error: "Twitch-Verbindung konnte nicht abgeschlossen werden.", detail: error.message });
    }
  }
  if (request.method === "POST" && url.pathname === "/api/twitch/disconnect") {
    if (!originAllowed(request)) return sendJson(response, 403, { error: "Origin nicht erlaubt." });
    const username = normalizeStreamKey(url.searchParams.get("username"));
    const account = twitchAccountFor(username);
    if (account) {
      clearTimeout(account.refreshTimer);
      try { account.eventSocket?.close(1000, "Twitch getrennt"); } catch {}
      for (const client of account.clients.values()) if (client?.readyState === WebSocket.OPEN) client.close(1000, "Twitch getrennt");
      twitchAccounts.delete(username);
      broadcastToStreamSources(username, { type: "chat-status", connected: false, platform: "twitch" });
    }
    return sendJson(response, 200, { ok: true }, { "access-control-allow-origin": request.headers.origin, vary: "Origin" });
  }
  if (request.method === "POST" && url.pathname === "/api/twitch/follower-mode") {
    if (!originAllowed(request)) return sendJson(response, 403, { error: "Origin nicht erlaubt." });
    let raw = "";
    for await (const chunk of request) { raw += chunk; if (Buffer.byteLength(raw, "utf8") > 2048) return sendJson(response, 413, { error: "Anfrage zu groß." }); }
    let body; try { body = JSON.parse(raw || "{}"); } catch { return sendJson(response, 400, { error: "Ungültige Anfrage." }); }
    const username = normalizeStreamKey(body.username);
    if (!username || typeof body.enabled !== "boolean") return sendJson(response, 400, { error: "Ungültiger Twitch-Account oder Modus." });
    const account = twitchAccountFor(username);
    if (!account) return sendJson(response, 409, { error: "Twitch ist nicht verbunden. Bitte erneut verbinden." });
    if (body.enabled && !account.scopes?.includes("moderator:read:followers")) {
      return sendJson(response, 403, { error: "Die Follower-Berechtigung fehlt. Bitte Twitch trennen und erneut verbinden, damit die neue Berechtigung erteilt werden kann." });
    }
    account.followersOnly = body.enabled;
    account.followerCache.clear();
    return sendJson(response, 200, { ok: true, followersOnly: account.followersOnly }, { "access-control-allow-origin": request.headers.origin, vary: "Origin" });
  }
  if (request.method === "GET" && url.pathname === "/api/twitch/status") {
    if (!originAllowed(request)) return sendJson(response, 403, { error: "Origin nicht erlaubt." });
    const username = normalizeStreamKey(url.searchParams.get("username"));
    const account = twitchAccountFor(username);
    const connected = Boolean(account?.eventSocket?.readyState === WebSocket.OPEN && account.subscribed);
    return sendJson(response, 200, { connected, username: username || null }, { "access-control-allow-origin": request.headers.origin, vary: "Origin" });
  }
  if (request.method === "GET" && url.pathname === "/api/twitch/connect") {
    if (!originAllowed(request)) return sendJson(response, 403, { error: "Origin nicht erlaubt." });
    const username = normalizeStreamKey(url.searchParams.get("username"));
    const account = twitchAccountFor(username);
    if (!account || !account.eventSocket || account.eventSocket.readyState !== WebSocket.OPEN || !account.subscribed) return sendJson(response, 409, { error: "Twitch-Chat ist noch nicht bereit. Bitte kurz warten oder erneut verbinden." }, { "access-control-allow-origin": request.headers.origin, vary: "Origin" });
    const token = randomBytes(32).toString("hex");
    account.clients.set(token, null);
    return sendJson(response, 200, { ok: true, username: account.username, displayName: account.displayName || account.username, profileImageUrl: account.profileImageUrl || "", websocketPath: "/twitch-ws/" + token }, { "access-control-allow-origin": request.headers.origin, vary: "Origin" });
  }


  if (url.pathname === "/internal/admin-snapshot" && request.method === "GET") {
    const expected = process.env.ADMIN_DATA_BRIDGE_TOKEN;
    if (!expected || request.headers.authorization !== `Bearer ${expected}`) return sendJson(response, 401, { error: "Nicht autorisiert." });
    const connections = [...sessions.values()].filter(session => !session.stopped).map(session => ({
      username: session.username,
      viewerCount: session.viewerCount ?? null,
      connectedPlayers: session.clients.size,
      lastEventAt: session.lastEventAt ?? null,
      lastEventType: session.lastEventType ?? null,
      eventCounts: session.eventCounts ?? {},
      chatEventsReceived: session.chatEventsReceived ?? 0,
      chatEventsForwarded: session.chatEventsForwarded ?? 0,
      chatClientDeliveries: session.chatClientDeliveries ?? 0,
      lastChatAt: session.lastChatAt ?? null,
      lastChatForwardedAt: session.lastChatForwardedAt ?? null,
      lastConnectorError: session.lastConnectorError ?? null,
      lastConnectorErrorAt: session.lastConnectorErrorAt ?? null
    }));
    const battles = [...battleRooms.values()].map(room => ({
      code: room.code, game: room.game, status: room.status, round: room.round || 0,
      score: { host: room.score?.host || 0, guest: room.score?.guest || 0 },
      host: room.host?.username || null, guest: room.guest?.username || null,
      solution: room.game === "fivex" ? room.targetWord || null : room.secretTarget || null,
      roundEnded: !!room.roundEnded
    }));
    return sendJson(response, 200, { connections, players: playerSnapshot(), battles });
  }

  if (url.pathname === "/internal/admin-streamer-action" && request.method === "POST") {
    const expected = process.env.ADMIN_DATA_BRIDGE_TOKEN;
    if (!expected || request.headers.authorization !== `Bearer ${expected}`) return sendJson(response, 401, { error: "Nicht autorisiert." });
    let raw = "";
    for await (const chunk of request) { raw += chunk; if (Buffer.byteLength(raw, "utf8") > 1024) return sendJson(response, 413, { error: "Anfrage zu groß." }); }
    let body; try { body = JSON.parse(raw || "{}"); } catch { return sendJson(response, 400, { error: "Ungültige Anfrage." }); }
    const username = normalizeUsername(body.username);
    if (!username || !STREAMER_TROLL_ACTIONS.has(body.action)) return sendJson(response, 400, { error: "Ungültiger Streamer oder Troll-Effekt." });
    const targets = [...sessions.values()].filter(session => !session.stopped && session.username.toLowerCase() === username.toLowerCase());
    let delivered = 0;
    const message = JSON.stringify({ type: "admin_action", action: body.action, issuedAt: new Date().toISOString() });
    for (const session of targets) for (const client of session.clients) {
      if (client.readyState === WebSocket.OPEN) { client.send(message); delivered += 1; }
    }
    if (!delivered) return sendJson(response, 404, { error: "Für diesen Streamer ist gerade kein PLAYFINITY-Spiel verbunden." });
    return sendJson(response, 200, { ok: true, username, action: body.action, delivered });
  }

  if (url.pathname === "/internal/admin-nudge" && request.method === "POST") {
    const expected = process.env.ADMIN_DATA_BRIDGE_TOKEN;
    if (!expected || request.headers.authorization !== `Bearer ${expected}`) return sendJson(response, 401, { error: "Nicht autorisiert." });
    let raw = "";
    for await (const chunk of request) { raw += chunk; if (Buffer.byteLength(raw, "utf8") > 512) return sendJson(response, 413, { error: "Anfrage zu groß." }); }
    let body; try { body = JSON.parse(raw || "{}"); } catch { return sendJson(response, 400, { error: "Ungültige Anfrage." }); }
    const username = normalizeUsername(body.username);
    if (!username) return sendJson(response, 400, { error: "Ungültiger Streamer-Name." });
    const targets = [...sessions.values()].filter(session => !session.stopped && session.username.toLowerCase() === username.toLowerCase());
    let delivered = 0;
    const message = JSON.stringify({ type: "admin_nudge", issuedAt: new Date().toISOString() });
    for (const session of targets) for (const client of session.clients) {
      if (client.readyState === WebSocket.OPEN) { client.send(message); delivered += 1; }
    }
    return sendJson(response, 200, { ok: true, username, delivered });
  }

  if (url.pathname === "/internal/admin-troll" && request.method === "POST") {
    const expected = process.env.ADMIN_DATA_BRIDGE_TOKEN;
    if (!expected || request.headers.authorization !== `Bearer ${expected}`) return sendJson(response, 401, { error: "Nicht autorisiert." });
    let raw = "";
    for await (const chunk of request) { raw += chunk; if (Buffer.byteLength(raw,"utf8") > 1024) return sendJson(response,413,{error:"Anfrage zu groß."}); }
    let body; try { body = JSON.parse(raw || "{}"); } catch { return sendJson(response,400,{error:"Ungültige Anfrage."}); }
    const player = activePlayers.get(String(body.playerId || ""));
    if (!player || player.socket.readyState !== WebSocket.OPEN || Date.now() - player.lastSeenAt > 10 * 60_000 || player.game === "menu") return sendJson(response,404,{error:"Spieler ist nicht mehr verbunden."});
    if (!PLAYER_TROLL_ACTIONS.has(body.action)) return sendJson(response,400,{error:"Unbekannte Troll-Aktion."});
    const prize = typeof body.prize === "string" ? body.prize.replace(/\s+/g, " ").trim().slice(0, 80) : "";
    if (body.action === "washer" && !prize) return sendJson(response,400,{error:"Bitte einen Gewinntext angeben."});
    player.socket.send(JSON.stringify({type:"admin_troll",action:body.action,...(body.action === "washer" ? {prize} : {})}));
    return sendJson(response,200,{ok:true,playerId:player.id,action:body.action,...(body.action === "washer" ? {prize} : {})});
  }


  if (request.method === "GET" && (url.pathname === "/admin" || url.pathname === "/admin/")) {
    try {
      const html = await readFile(new URL("./admin.html", import.meta.url));
      response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" });
      return response.end(html);
    } catch { return sendJson(response, 500, { error: "Admin-Oberfläche konnte nicht geladen werden." }); }
  }

  if (request.method === "GET" && url.pathname === "/internal/admin-snapshot") {
    const expected = process.env.ADMIN_DATA_BRIDGE_TOKEN;
    if (!expected || request.headers.authorization !== `Bearer ${expected}`) {
      return sendJson(response, 401, { error: "Nicht autorisiert." });
    }
    const connections = [...sessions.values()].filter(session => !session.stopped).map(session => ({
      username: session.username,
      viewerCount: session.viewerCount ?? null,
      connectedPlayers: session.clients.size,
      lastEventAt: session.lastEventAt ?? null
    }));
    return sendJson(response, 200, { connections });
  }

  if (url.pathname.startsWith("/admin/")) {
    if (!adminAuth) return sendJson(response, 503, { error: "Admin ist noch nicht konfiguriert. Bitte Passwort-Hash und Salt in Render setzen." });
    if (request.method === "POST" && !adminOriginAllowed(request)) return sendJson(response, 403, { error: "Origin nicht erlaubt." });
    if (request.method === "POST" && !allowRequest(request)) return sendJson(response, 429, { error: "Zu viele Admin-Anfragen." });
    if (request.method === "POST" && url.pathname === "/admin/login") {
      const body = await readAdminBody(request);
      if (!body) return sendJson(response, 400, { error: "Ungültige Anfrage." });
      const token = adminAuth.login(body.password);
      if (!token) return sendJson(response, 401, { error: "Anmeldung fehlgeschlagen." });
      return sendJson(response, 200, { ok: true }, { "set-cookie": `${ADMIN_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=1800` });
    }
    if (request.method === "POST" && url.pathname === "/admin/logout") {
      const token = readAdminCookie(request); if (token) adminAuth.logout(token);
      return sendJson(response, 200, { ok: true }, { "set-cookie": `${ADMIN_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` });
    }
    if (!adminAuthenticated(request)) return sendJson(response, 401, { error: "Anmeldung erforderlich." });
    if (request.method === "GET" && url.pathname === "/admin/status") return sendJson(response, 200, { authenticated: true });
    if (request.method === "GET" && url.pathname === "/admin/live-connections") {
      const connections = [...sessions.values()].filter(session => !session.stopped).map(session => ({
        username: session.username, viewerCount: session.viewerCount ?? null,
        connectedPlayers: session.clients.size,
        lastEventAt: session.lastEventAt,
        lastEventType: session.lastEventType,
        eventCounts: session.eventCounts,
        chatEventsReceived: session.chatEventsReceived,
        chatEventsForwarded: session.chatEventsForwarded,
        chatClientDeliveries: session.chatClientDeliveries,
        lastChatAt: session.lastChatAt,
        lastChatForwardedAt: session.lastChatForwardedAt,
        lastConnectorError: session.lastConnectorError,
        lastConnectorErrorAt: session.lastConnectorErrorAt,
        players: [...activePlayers.values()]
          .filter(player => player.active && player.socket.readyState === WebSocket.OPEN &&
            player.streamerUsername && player.streamerUsername.toLowerCase() === session.username.toLowerCase())
          .map(player => ({ playerId: player.id, name: player.name, game: player.game, streamerUsername: player.streamerUsername })),
        lastEventAt: session.lastEventAt ?? null
      }));
      const solutions = [...activePlayers.values()]
        .filter(player => player.active && player.socket.readyState === WebSocket.OPEN && player.streamerUsername && player.solution)
        .map(player => ({ streamerUsername: player.streamerUsername, game: player.game, solution: player.solution, updatedAt: player.lastSeenAt }));
      const battles = [...battleRooms.values()].map(room => ({
        code: room.code,
        game: room.game,
        status: room.status,
        round: room.round || 0,
        score: { host: room.score?.host || 0, guest: room.score?.guest || 0 },
        host: room.host?.username || "Streamer A",
        guest: room.guest?.username || "Streamer B",
        solution: room.game === "fivex" ? room.targetWord || null : room.secretTarget || null,
        roundEnded: !!room.roundEnded
      }));
      return sendJson(response, 200, { connections, solutions, battles });
    }

    if (request.method === "POST" && url.pathname === "/admin/streamer-action") {
      const body = await readAdminBody(request);
      if (!body) return sendJson(response, 400, { error: "Ungültige Anfrage." });
      const username = typeof body.username === "string" ? body.username.trim().replace(/^@/, "") : "";
      const action = typeof body.action === "string" ? body.action : "";
      if (!/^[A-Za-z0-9._]{2,24}$/.test(username) || !STREAMER_TROLL_ACTIONS.has(action)) {
        return sendJson(response, 400, { error: "Ungültiger Streamer oder Troll-Effekt." });
      }
      const targets = [...sessions.values()].filter(session =>
        !session.stopped && session.username.toLowerCase() === username.toLowerCase()
      );
      let delivered = 0;
      const message = JSON.stringify({ type: "admin_action", action, issuedAt: new Date().toISOString() });
      for (const session of targets) {
        for (const client of session.clients) {
          if (client.readyState === WebSocket.OPEN) { client.send(message); delivered += 1; }
        }
      }
      return sendJson(response, delivered ? 200 : 409, {
        ok: delivered > 0, username, action, delivered,
        error: delivered ? undefined : "Für diesen Streamer ist gerade kein Playfinity-Fenster verbunden."
      });
    }
    if (request.method === "POST" && url.pathname === "/admin/troll-player") {
      const body = await readAdminBody(request);
      if (!body) return sendJson(response, 400, { error: "Ungültige Anfrage." });
      const playerId = typeof body.playerId === "string" ? body.playerId : "";
      const prize = typeof body.prize === "string" ? body.prize.replace(/[\u0000-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim().slice(0, 80) : "";
      const player = activePlayers.get(playerId);
      if (!player || player.socket.readyState !== WebSocket.OPEN || Date.now() - player.lastSeenAt > 10 * 60_000 || player.game === "menu") {
        return sendJson(response, 404, { error: "Spieler ist nicht mehr verbunden." });
      }
      const action = typeof body.action === "string" ? body.action : "washer";
      if (!PLAYER_TROLL_ACTIONS.has(action)) return sendJson(response, 400, { error: "Unbekannte Troll-Aktion." });
      if (action === "washer" && !prize) return sendJson(response, 400, { error: "Bitte einen Gewinntext angeben." });
      player.socket.send(JSON.stringify({ type: "admin_troll", action, ...(action === "washer" ? { prize } : {}) }));
      return sendJson(response, 200, { ok: true, playerId, game: player.game, action, ...(action === "washer" ? { prize } : {}) });
    }
    if (request.method === "GET" && url.pathname === "/admin/metrics") {
      try {
        const data = await readPersistentUsage();
        const active = [...usageStats.sessions.values()].filter(s => s.active && Date.now() - s.lastSeenAt <= 90000);
        const pageViews = Number(data.page_views || 0), totalPlayMs = Number(data.total_play_ms || 0);
        const todayPageViews = Number(data.today_page_views || 0), todayPlayMs = Number(data.today_play_ms || 0);
        const longestMs = Math.max(Number(data.longest_session_ms || 0), ...active.map(s => s.playMs), 0);
        const todayLongestMs = Math.max(Number(data.today_longest_session_ms || 0), ...active.map(s => s.playMs), 0);
        return sendJson(response, 200, { day: new Date().toISOString().slice(0, 10), pageViews, uniqueVisitors: Number(data.unique_visitors || 0),
          totalPlayMinutes: Math.round(totalPlayMs / 60000 * 10) / 10,
          averagePlayMinutesPerVisit: pageViews ? Math.round(totalPlayMs / pageViews / 60000 * 10) / 10 : 0,
          activeSessions: active.length, longestSessionMinutes: Math.round(longestMs / 60000 * 10) / 10,
          todayPageViews, todayUniqueVisitors: Number(data.today_unique_visitors || 0),
          todayPlayMinutes: Math.round(todayPlayMs / 60000 * 10) / 10,
          todayAveragePlayMinutesPerVisit: todayPageViews ? Math.round(todayPlayMs / todayPageViews / 60000 * 10) / 10 : 0,
          todayLongestSessionMinutes: Math.round(todayLongestMs / 60000 * 10) / 10, storage: "supabase", period: "all_time" });
      } catch (error) {
        console.error("[Admin metrics] Supabase read failed:", error?.message || error);
        return sendJson(response, 503, { error: "Statistiken sind momentan nicht verfügbar." });
      }
    }
    return sendJson(response, 404, { error: "Admin-Endpunkt nicht gefunden." });
  }

  if (request.method === "GET" && url.pathname === "/health") {
    return sendJson(response, 200, {
      ok: true,
      service: "playfinity-tiktok-connector",
      activeStreams: sessions.size
    });
  }

  if (request.method === "OPTIONS" && ["/api/connect", "/api/reconnect"].includes(url.pathname)) {
    if (!originAllowed(request)) return sendJson(response, 403, { error: "Origin not allowed" });
    response.writeHead(204, {
      "access-control-allow-origin": request.headers.origin,
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "content-type",
      "access-control-max-age": "600",
      "vary": "Origin"
    });
    return response.end();
  }

  if (request.method === "POST" && url.pathname === "/api/reconnect") {
    if (!originAllowed(request)) return sendJson(response, 403, { error: "Diese Herkunft ist nicht freigegeben." });
    if (!allowRequest(request)) return sendJson(response, 429, { error: "Zu viele Verbindungsversuche. Bitte kurz warten." });
    let rawBody = "";
    for await (const chunk of request) { rawBody += chunk; if (rawBody.length > 2048) return sendJson(response, 413, { error: "Anfrage zu groß." }); }
    let body; try { body = JSON.parse(rawBody || "{}"); } catch { return sendJson(response, 400, { error: "Ungültige Anfrage." }); }
    const username = normalizeUsername(body.username);
    const clientId = normalizeClientId(body.clientId);
    if (!username) return sendJson(response, 400, { error: "Bitte einen gültigen TikTok-@Namen eingeben." });
    if (!clientId) return sendJson(response, 400, { error: "Ungültige Client-Sitzung." });
    const sessionKey = sessionKeyFor(username, clientId);
    try {
      let session = sessions.get(sessionsByUsername.get(sessionKey));
      if (!session || session.stopped) session = await startSession(username, clientId);
      else {
        if (!session.reconnecting) {
          session.reconnecting = (async () => {
            const nextConnection = new TikTokLiveConnection(username, { processInitialData: false, fetchRoomInfoOnConnect: true });
            attachTikTokListeners(session, nextConnection);
            try {
              await nextConnection.connect();
              console.log(`[TikTok] @${username}: TikTok-LIVE-Verbindung erfolgreich wiederhergestellt; warte auf Chat-Events.`);
              const previousConnection = session.connection;
              session.connection = nextConnection;
              session.lastConnectorError = null;
              session.lastConnectorErrorAt = null;
              broadcast(session, { type: "connector_reconnected", message: "TikTok LIVE wurde neu verbunden." });
              if (previousConnection && previousConnection !== nextConnection) { try { await previousConnection.disconnect(); } catch {} }
            } catch (error) {
              try { await nextConnection.disconnect(); } catch {}
              throw error;
            }
          })().finally(() => { session.reconnecting = null; });
        }
        await session.reconnecting;
      }
      return sendJson(response, 200, { ok: true, username: session.username, websocketPath: `/ws/${session.token}`, message: "TikTok LIVE neu verbunden." }, { "access-control-allow-origin": request.headers.origin, "vary": "Origin" });
    } catch (error) {
      console.error("[TikTok] Reconnect für @" + username + " fehlgeschlagen (" + (error?.name || "Error") + (error?.code ? "/" + error.code : "") + "):", error?.stack || error?.message || error);
      return sendJson(response, 502, { error: "TikTok-LIVE konnte nicht neu verbunden werden. Ist der Account gerade live?", detail: String(error?.message || "Unbekannter Verbindungsfehler").slice(0, 300) }, { "access-control-allow-origin": request.headers.origin, "vary": "Origin" });
    }
  }

  if (request.method === "POST" && url.pathname === "/api/connect") {
    if (!originAllowed(request)) return sendJson(response, 403, { error: "Diese Herkunft ist nicht freigegeben." });
    if (!allowRequest(request)) return sendJson(response, 429, { error: "Zu viele Verbindungsversuche. Bitte kurz warten." });

    let rawBody = "";
    for await (const chunk of request) {
      rawBody += chunk;
      if (rawBody.length > 2048) return sendJson(response, 413, { error: "Anfrage zu groß." });
    }

    let body;
    try {
      body = JSON.parse(rawBody || "{}");
    } catch {
      return sendJson(response, 400, { error: "Ungültige Anfrage." });
    }

    const username = normalizeUsername(body.username);
    const clientId = normalizeClientId(body.clientId);
    if (!username) return sendJson(response, 400, { error: "Bitte einen gültigen TikTok-@Namen eingeben." });
    if (!clientId) return sendJson(response, 400, { error: "Ungültige Client-Sitzung." });

    try {
      const session = await startSession(username, clientId, body.followersOnly === true);
      return sendJson(response, 200, {
        ok: true,
        username: session.username,
        websocketPath: `/ws/${session.token}`,
        message: "TikTok LIVE verbunden."
      }, {
        "access-control-allow-origin": request.headers.origin,
        "vary": "Origin"
      });
    } catch (error) {
      console.error("[TikTok] Verbindung für @" + username + " fehlgeschlagen (" + (error?.name || "Error") + (error?.code ? "/" + error.code : "") + "):", error?.stack || error?.message || error);
      return sendJson(response, 502, {
        error: "TikTok-LIVE konnte nicht erreicht werden. Ist der Account gerade live?",
        detail: String(error?.message || "Unbekannter Verbindungsfehler").slice(0, 300)
      }, {
        "access-control-allow-origin": request.headers.origin,
        "vary": "Origin"
      });
    }
  }

  if (request.method === "OPTIONS" && (url.pathname === "/api/stream-control/connect" || url.pathname === "/api/stream-source/register")) {
    if (!originAllowed(request)) return sendJson(response, 403, { error: "Origin not allowed" });
    response.writeHead(204, { "access-control-allow-origin": request.headers.origin, "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type", "access-control-max-age": "600", vary: "Origin" });
    return response.end();
  }
  if (request.method === "POST" && url.pathname === "/api/stream-source/register") {
    // TikTok LIVE Studio browser sources can omit the Origin header. This endpoint
    // only creates an unguessable source ID; the normal control endpoint remains origin-checked.
    if (request.headers.origin && request.headers.origin !== "null" && !originAllowed(request)) { console.warn("[StreamSource] Registration rejected; Origin:", request.headers.origin, "Host:", request.headers.host || "(missing)"); return sendJson(response, 403, { error: "Origin not allowed", receivedOrigin: request.headers.origin }); }
    let raw = "";
    for await (const chunk of request) { raw += chunk; if (raw.length > 1024) return sendJson(response, 413, { error: "Anfrage zu groß." }); }
    let body; try { body = JSON.parse(raw || "{}"); } catch { return sendJson(response, 400, { error: "Ungültige Anfrage." }); }
    // Legacy test streams intentionally have no streamer identity. Keep them
    // discoverable by every connected control room, while personal sources remain scoped.
    const ownerUsername = body.username == null || body.username === "" ? "__test__" : normalizeStreamKey(body.username);
    if (!ownerUsername) return sendJson(response, 400, { error: "Ungültiger Streamername." });
    const id = randomBytes(12).toString("hex");
    streamSources.set(id, { id, ownerUsername, socket: null, room: null, lastView: null, chatConnected: null, createdAt: Date.now() });
    console.log("[StreamSource] Registration created for @" + ownerUsername);
    return sendJson(response, 200, { ok: true, sourceId: id, websocketPath: "/stream-source/" + id }, { "access-control-allow-origin": request.headers.origin || "*", vary: "Origin" });
  }
  if (request.method === "POST" && url.pathname === "/api/stream-control/connect") {
    if (!originAllowed(request)) return sendJson(response, 403, { error: "Origin not allowed" });
    let raw = "";
    for await (const chunk of request) { raw += chunk; if (raw.length > 1024) return sendJson(response, 413, { error: "Anfrage zu groß." }); }
    let body; try { body = JSON.parse(raw || "{}"); } catch { return sendJson(response, 400, { error: "Ungültige Anfrage." }); }
    const username = normalizeStreamKey(body.username);
    if (!username) return sendJson(response, 400, { error: "Bitte einen gültigen TikTok-Benutzernamen eingeben." });
    const room = streamControlRooms.get(username) || { clients: new Set(), lastSeen: Date.now() };
    room.lastSeen = Date.now(); streamControlRooms.set(username, room);
    return sendJson(response, 200, { ok: true, username, websocketPath: "/stream-control/" + encodeURIComponent(username) }, { "access-control-allow-origin": request.headers.origin, vary: "Origin" });
  }
  return sendJson(response, 404, { error: "Nicht gefunden." });
});

const streamControlRooms = new Map();
const streamSources = new Map();
function normalizeStreamKey(value) {
  if (typeof value !== "string") return "";
  const key = value.trim().replace(/^@/, "").toLowerCase();
  return /^[a-z0-9._]{2,24}$/.test(key) ? key : "";
}
const websocketServer = new WebSocketServer({ noServer: true });

server.on("upgrade", (request, socket, head) => {
  const origin = request.headers.origin;
  const pathname = new URL(request.url || "/", "http://localhost").pathname;
  if (pathname === "/players") {
    if (!originAllowed(request)) { socket.write("HTTP/1.1 403 Forbidden\\r\\n\\r\\n"); socket.destroy(); return; }
    websocketServer.handleUpgrade(request, socket, head, websocket => websocketServer.emit("player-connection", websocket, request));
    return;
  }
  if (pathname.startsWith("/stream-control/")) {
    if (!originAllowed(request)) { console.warn("[StreamControl] WebSocket rejected; Origin:", origin || "(missing)"); socket.write("HTTP/1.1 403 Forbidden\\r\\n\\r\\n"); socket.destroy(); return; }
    websocketServer.handleUpgrade(request, socket, head, websocket => websocketServer.emit("stream-control-connection", websocket, pathname.slice("/stream-control/".length)));
    return;
  }
  if (pathname.startsWith("/stream-source/")) {
    // The source ID is a random 96-bit capability created by the registration endpoint.
    // Permit missing Origin from TikTok LIVE Studio, but still validate any supplied Origin.
    if (origin && origin !== "null" && !originAllowed(request)) { console.warn("[StreamSource] WebSocket rejected; Origin:", origin); socket.write("HTTP/1.1 403 Forbidden\\r\\n\\r\\n"); socket.destroy(); return; }
    console.log("[StreamSource] WebSocket upgrade accepted; Origin:", origin || "(missing)");
    websocketServer.handleUpgrade(request, socket, head, websocket => websocketServer.emit("stream-source-connection", websocket, pathname.slice("/stream-source/".length)));
    return;
  }
  if (pathname.startsWith("/twitch-ws/")) {
    if (!originAllowed(request)) { socket.write("HTTP/1.1 403 Forbidden\\r\\n\\r\\n"); socket.destroy(); return; }
    const twitchToken = pathname.slice("/twitch-ws/".length);
    const account = [...twitchAccounts.values()].find(item => item.clients.has(twitchToken));
    if (!account) { socket.write("HTTP/1.1 403 Forbidden\\r\\n\\r\\n"); socket.destroy(); return; }
    websocketServer.handleUpgrade(request, socket, head, websocket => {
      account.clients.set(twitchToken, websocket);
      websocket.send(JSON.stringify({ type: "connected", streamer: account.username }));
      websocket.on("close", () => account.clients.delete(twitchToken));
      websocket.on("error", () => account.clients.delete(twitchToken));
    });
    return;
  }
  const token = pathname.startsWith("/ws/") ? pathname.slice(4) : "";
  const session = sessions.get(token);

  if (!originAllowed(request) || !session || session.stopped) {
    console.warn("[TikTokChat] WebSocket abgelehnt; Origin:", origin || "(missing)", "Session:", session ? "found" : "missing");
    socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
    socket.destroy();
    return;
  }

  websocketServer.handleUpgrade(request, socket, head, (websocket) => {
    websocketServer.emit("connection", websocket, request, session);
  });
});

websocketServer.on("player-connection", (websocket) => {
  const id = randomBytes(8).toString("hex");
  const fallbackName = "Spieler-" + id.slice(0,4).toUpperCase();
  const player = { id, name:fallbackName, fallbackName, streamerUsername:null, game:"menu", platform:"browser", solution:"", active:true, connectedAt:new Date().toISOString(), lastSeenAt:Date.now(), socket:websocket };
  activePlayers.set(id, player);
  websocket.send(JSON.stringify({type:"registered",playerId:id,name:player.name}));
  websocket.send(JSON.stringify({type:"streamer-list",streamers:liveStreamerSnapshot()}));
  websocket.on("message", raw => {
    if (Buffer.byteLength(raw) > 512) return;
    let message; try { message = JSON.parse(String(raw)); } catch { return; }
    if (message.type === "battle") { handleBattleMessage(player,message); return; }
    if (message.type !== "presence") return;
    player.game = PLAYER_GAMES.has(message.game) ? message.game : "menu";
    player.platform = message.platform === "app" ? "app" : "browser";
    const streamerUsername = typeof message.streamerUsername === "string" ? normalizeUsername(message.streamerUsername) : null;
    player.streamerUsername = streamerUsername;
    player.name = streamerUsername ? "@" + streamerUsername : player.fallbackName;
    player.active = message.active === true;
    const solution = typeof message.solution === "string" ? message.solution.trim() : "";
    player.solution = player.active && player.game !== "menu" && /^[A-Za-zÄÖÜäöüßẞ -]{1,80}$/.test(solution) ? solution : "";
    player.lastSeenAt = Date.now();
    activePlayers.set(id, player);
    broadcastStreamerList();
    broadcastBattleLobbies();
  });
  websocket.on("close", () => { removeBattlePlayer(player,"Deine Verbindung wurde getrennt."); activePlayers.delete(id); broadcastStreamerList(); });
  websocket.on("error", () => { removeBattlePlayer(player,"Deine Verbindung wurde getrennt."); activePlayers.delete(id); broadcastStreamerList(); });
});

function sourcesFor(username) {
  return [...streamSources.values()]
    .filter(s => (s.ownerUsername === username || s.ownerUsername === "__test__") && s.socket?.readyState === WebSocket.OPEN)
    .map(s => ({ id: s.id, label: s.ownerUsername === "__test__" ? "Test-Stream · " + s.id.slice(0, 4).toUpperCase() : "Quelle @" + username + " · " + s.id.slice(0, 4).toUpperCase(), claimed: !!s.room }));
}
function sendSourceList() {
  for (const [username, room] of streamControlRooms) {
    const sources = sourcesFor(username);
    for (const client of room.clients) if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify({ type: "sources", sources }));
  }
}
websocketServer.on("stream-source-connection", (websocket, id) => {
  const source = streamSources.get(id);
  if (!source) { console.warn("[StreamSource] WebSocket opened with unknown/expired source ID."); websocket.close(1008, "Unknown source"); return; }
  console.log("[StreamSource] WebSocket connected for @" + source.ownerUsername);
  source.socket = websocket;
  websocket.send(JSON.stringify({ type: "source-connected" }));
  websocket.on("message", raw => {
    if (Buffer.byteLength(raw) > 750_000) return;
    let message; try { message = JSON.parse(String(raw)); } catch { return; }
    if (message.type === "chat-status" && typeof message.connected === "boolean") {
      // Cache status even if the control panel has not claimed this source yet.
      source.chatConnected = message.connected;
      if (source.room) for (const client of source.room.clients) if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify({ type: "chat-status", connected: message.connected }));
      return;
    }
    if (message.type === "solution-state" && typeof message.answer === "string") {
      if (source.room) for (const client of source.room.clients) if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify({ type: "solution-state", game: String(message.game || ""), answer: message.answer.slice(0, 200) }));
      return;
    }
    if (message.type === "preview-frame" && typeof message.data === "string" && message.data.length <= 700_000) {
      if (source.room) for (const client of source.room.clients) if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify({ type: "preview-frame", data: message.data, capturedAt: Date.now() }));
      return;
    }
    if (message.type !== "view-applied" || typeof message.ok !== "boolean") return;
    const reply = JSON.stringify({ type: "view-applied", requestId: typeof message.requestId === "string" ? message.requestId : null, game: typeof message.game === "string" ? message.game : "menu", ok: message.ok });
    if (source.room) for (const client of source.room.clients) if (client.readyState === WebSocket.OPEN) client.send(reply);
  });
  sendSourceList();
  websocket.on("close", () => { streamSources.delete(id); sendSourceList(); });
  websocket.on("error", () => { streamSources.delete(id); sendSourceList(); });
});
websocketServer.on("stream-control-connection", (websocket, encodedKey) => {
  const key = normalizeStreamKey(decodeURIComponent(encodedKey));
  if (!key) { websocket.close(1008, "Invalid streamer"); return; }
  const room = streamControlRooms.get(key) || { clients: new Set(), lastSeen: Date.now(), sourceId: null };
  room.lastSeen = Date.now(); room.clients.add(websocket); streamControlRooms.set(key, room);
  websocket.send(JSON.stringify({ type: "stream-control-connected", username: key }));
  websocket.send(JSON.stringify({ type: "sources", sources: sourcesFor(key) }));
  websocket.on("message", raw => {
    if (Buffer.byteLength(raw) > 4096) return;
    let msg; try { msg = JSON.parse(String(raw)); } catch { return; }
    if (msg.type === "sources-request") {
      websocket.send(JSON.stringify({ type: "sources", sources: sourcesFor(key) }));
      return;
    }
    if (msg.type === "test-chat") {
      const source = streamSources.get(room.sourceId);
      if (!source || source.ownerUsername !== key || source.socket?.readyState !== WebSocket.OPEN) {
        websocket.send(JSON.stringify({ type: "test-chat-result", ok: false, message: "Keine passende Streamquelle verbunden." }));
        return;
      }
      const text = typeof msg.text === "string" ? msg.text.trim().slice(0, 120) : "";
      if (!text) {
        websocket.send(JSON.stringify({ type: "test-chat-result", ok: false, message: "Testnachricht ist leer." }));
        return;
      }
      source.socket.send(JSON.stringify({ type: "test-chat", text, username: key }));
      websocket.send(JSON.stringify({ type: "test-chat-result", ok: true, message: "Testnachricht an die Streamquelle gesendet." }));
      return;
    }
    if (msg.type === "preview-start" || msg.type === "preview-stop") {
      const source = streamSources.get(room.sourceId);
      if (source?.socket?.readyState === WebSocket.OPEN) source.socket.send(JSON.stringify({ type: msg.type }));
      else websocket.send(JSON.stringify({ type: "preview-error", message: "Keine aktive Streamquelle verbunden." }));
      return;
    }
    if (msg.type === "claim" && typeof msg.sourceId === "string") {
      const source = streamSources.get(msg.sourceId);
      if (!source || (source.ownerUsername !== key && source.ownerUsername !== "__test__") || source.socket?.readyState !== WebSocket.OPEN) { websocket.send(JSON.stringify({ type: "claim-error", message: "Diese Streamquelle gehört nicht zu diesem TikTok-Benutzerkonto oder ist nicht mehr verfügbar." })); return; }
      if (source.room && source.room !== room) { websocket.send(JSON.stringify({ type: "claim-error", message: "Diese Streamquelle wird bereits gesteuert." })); return; }
      if (room.sourceId && room.sourceId !== source.id) { const previous=streamSources.get(room.sourceId); if(previous) previous.room=null; }
      room.sourceId=source.id; source.room=room;
      websocket.send(JSON.stringify({ type: "claimed", sourceId: source.id }));
      // Replay cached TikTok chat state if it arrived before this source was claimed.
      if (typeof source.chatConnected === "boolean") websocket.send(JSON.stringify({ type: "chat-status", connected: source.chatConnected }));
      if (source.lastView) source.socket.send(JSON.stringify({ type: "view", view: source.lastView }));
      sendSourceList(); return;
    }
    if (msg.type !== "view" || !msg.view || typeof msg.view !== "object") return;
    const view = { format: ["portrait","wide","free"].includes(msg.view.format) ? msg.view.format : "portrait", showScore: msg.view.showScore !== false, game: ["menu","fivex","wordfinity","playduko","megasize","hangmann","guessmoji","guesswhat"].includes(msg.view.game) ? msg.view.game : "menu", streamerUsername: normalizeUsername(msg.view.streamerUsername) || null, hideHeader: msg.view.hideHeader === true, hangmanChatEnabled: msg.view.hangmanChatEnabled === true, hangmanAutoCategory: msg.view.hangmanAutoCategory === true, hangmanAction: msg.view.hangmanAction === "category" ? "category" : undefined, wordfinityAction: ["category","letter","hint"].includes(msg.view.wordfinityAction) ? msg.view.wordfinityAction : undefined, playdukoAction: msg.view.playdukoAction === "hint" ? "hint" : undefined, adminAction: msg.view.adminAction === "skipRound" ? "skipRound" : undefined };
    room.lastSeen = Date.now();
    const source=streamSources.get(room.sourceId);
    if(source?.socket?.readyState===WebSocket.OPEN){source.lastView=view;source.socket.send(JSON.stringify({type:"view",requestId:typeof msg.requestId==="string"?msg.requestId:null,view,updatedAt:Date.now()}));websocket.send(JSON.stringify({type:"view-sent",requestId:msg.requestId||null}));}else{websocket.send(JSON.stringify({type:"view-error",message:"Keine aktive Streamquelle zugeordnet. Bitte Streamquelle erneut auswählen."}));}
  });
  websocket.on("close", () => { room.clients.delete(websocket); room.lastSeen = Date.now(); if(!room.clients.size && room.sourceId){const source=streamSources.get(room.sourceId);if(source)source.room=null;room.sourceId=null;sendSourceList();} });
  websocket.on("error", () => room.clients.delete(websocket));
});

websocketServer.on("connection", (websocket, _request, session) => {
  clearTimeout(session.idleTimer);
  session.clients.add(websocket);
  console.log(`[TikTokChat] @${session.username}: Chat-Client verbunden (Clients: ${session.clients.size}).`);
  websocket.send(JSON.stringify({
    type: "connected",
    streamer: session.username,
    receivedAt: new Date().toISOString()
  }));

  websocket.on("error", (error) => {
    console.error(`[TikTokChat] @${session.username}: WebSocket-Clientfehler:`, error?.message || error);
  });

  websocket.on("close", () => {
    session.clients.delete(websocket);
    console.log(`[TikTokChat] @${session.username}: Chat-Client getrennt (Clients: ${session.clients.size}).`);
    if (session.clients.size === 0) {
      // Eine verbundene Streamquelle hält den TikTok-Upstream auch ohne Chat-WebSocket offen.
      scheduleIdleStop(session);
    }
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`PLAYFINITY TikTok Connector listening on port ${PORT}`);
});

process.on("SIGTERM", () => {
  for (const session of sessions.values()) stopSession(session);
  server.close(() => process.exit(0));
});
