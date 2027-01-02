# Usage & Embedding Guide

Fire-V-Player is designed to be embedded in the **Banter** VR social platform, and in SideQuest/Altspace Creator SDK worlds (see [Snippet](#sidequest--altspace-creator-sdk-snippet)). Its behavior is configured through attributes on a single `<script>` tag, or a `<bs-snippet>` element.

## Getting Started: Adding the Snippet

In a SideQuest / Altspace Creator SDK world, add the player as a snippet. Its slug is **`fire-v-player`**. Only one Fire-V-Player per world is supported. There are two ways to add it.

### In Unity

1. Create an empty GameObject (**GameObject > Create Empty**).
2. Make sure its Transform **Position is `0 0 0`** (and its Rotation `0 0 0`). The snippet's settings are world values: the player never sees the GameObject, so moving it (or its parents) doesn't move the player, and the SDK's blue outlines are then off by however far it's moved. The orange [live preview](#in-unity) always shows the real place, and labels the object when it isn't at the origin.
3. **Add Component** and pick **Snippet** (`BSSnippet`).
4. Type `fire-v-player` as the slug, then refresh / load it. The component downloads the snippet and writes it into your world's `Assets/WebRoot/index.html`.
5. The player's settings now show in the Inspector. Change them there, or drag the handles in the Scene view to place the screen, buttons and playlist panel. See [Settings](#sidequest--altspace-creator-sdk-snippet) for what each one does.

**Live preview (optional):** the SDK's outlines follow a setting's position, but not its scale or rotation. For a preview that updates as you change anything, copy [`unity/Editor/FireVPlayerSnippetPreview.cs`](unity/Editor/FireVPlayerSnippetPreview.cs) into an `Editor` folder in your project (e.g. `Assets/Editor/`). With the snippet's GameObject selected, it draws the screen, buttons and playlist panel in orange, and karaoke's Singers button in pink, where the player will put them. In karaoke it also gives the Singers button a drag handle, which the SDK doesn't, and it outlines [extra rows of buttons](#sidequest--altspace-creator-sdk-snippet) (`button-2-position`, ...) with a drag handle each. Each outline is solid where it's in front of the world and dotted where a mesh hides it, so where it meets a wall shows as an edge. The screen and the playlist panel also say how far the wall behind them is (only meshes with a collider count), and whether they're parallel to it. **Leave a gap of about 1 cm** between the screen and a wall: closer than that, the wall can flicker through the picture, in the Scene view and in the world. The label turns red when it's too close or has gone into the wall. It also makes **Undo and Redo work for snippet settings**: the SDK leaves them out of Undo, so Ctrl+Z after changing a setting or dragging a gizmo undid something else instead. A drag, or a quick run of typing in one field, is one Undo step. This works for every snippet in the world, not only Fire-V-Player.

#### Second screens

To show the video on more surfaces, give any object a **BS Material** and name the object `Fire-V-Player` (or anything starting with it, such as `Fire-V-Player Left Wall`). Typing `Fire-V-Player` into the BS Material's **Texture** field works too, but some clients load that field empty, so the name is the safer choice. It works on any shape, such as a flat quad, a curved screen or a sphere, and needs no camera or render texture.

In the world, the player shows whatever its own screen draws on it:
- **YouTube and most links:** the space page.
- **Twitch:** the player's own browser.
- **Video files on the world's video player:** second screens show the video's own picture, at its own size, from its first frame on. While the player's screen has words over the video, second screens show the same words as pictures: Loading, Starting soon (waiting for everyone to load it), and karaoke's Get ready and 3, 2, 1. They switch to the video when it starts, so they don't show it playing muted while it waits and then going back to the start. Its lyrics and captions show on them too, on up to 8 second screens that are flat rectangles (an SDK plane or a Unity quad): on a curved screen or any other shape there's just the picture.

While the player loads, second screens show a "Fire-V-Player loading" picture. Before the player starts, Unity draws a Texture of `Fire-V-Player` as plain white, so for a screen marked by its name, put the picture's link in **Texture** instead to show it from the moment the world loads: `https://firer.at/files/fvp/SecondScreenLoading.png`.

For a ready-made one, copy [`unity/Editor/FireVPlayerSecondScreen.cs`](unity/Editor/FireVPlayerSecondScreen.cs) into the same `Editor` folder. Then use **GameObject > Fire-V-Player > Second Screen** (or right-click in the Hierarchy). It makes a 16:9 quad named `Fire-V-Player`, as wide as the player's screen, with the loading picture as its Texture.

Second screens only show the video in the world.

For a big screen that also plays 3D videos, with nothing to make in Unity, see [3D Screen](#3d-screen).

**Camera screens** (a camera filming the screen into a render texture, such as a "RenderTextureScreen" prefab) also show video files, but render the scene again every frame. The camera must film exactly the screen. Its orthographic size is half the screen's height: 0.28125 × the snippet's `scale`, so 0.5625 at `scale="2"`. If it doesn't match, the picture comes out cropped or shrunk.

To set it up, select the prefab and use **GameObject > Fire-V-Player > Fit Camera Screen to Player**. That puts the prefab where the screen is and sizes its cameras. Turn off any placeholder screen in the prefab before building: it sits where the video is and flickers with it.

### On the website

1. Edit your world on the website and open the **Snippets** section.
2. Choose to show **All** snippets, then search for or scroll to **Fire-V-Player** and open it.
3. Use **Copy & open index.html**, and paste the copied code into your world's HTML (`index.html`), between the `<!-- snippet section -->` comments if your page has them.
4. Change the settings by editing the attributes in the pasted code. See [Settings](#sidequest--altspace-creator-sdk-snippet) for what each one does.

## Modes

The player has two primary modes, determined by which script you include (or, for a snippet, its `karaoke` checkbox):

- **Playlist Mode:** The default collaborative player. Use `playlist.js`, or leave the snippet's `karaoke` unticked.
- **Karaoke Mode:** A turn-based system where users join a queue to sing. Use `karaoke.js`, or tick the snippet's `karaoke`.

That choice is the default. In a Creator SDK world a space admin can switch the mode in world from the panel; see [Switching mode in world](#switching-mode-in-world).

## Basic Example (Playlist Mode)

```html
<!-- This script is intended to be used within a Banter world's HTML. -->
<script
  src="https://vidya.firer.at/playlist.js"
  instance="my-private-room"
  playlist="PLZWiw-xxQ4SPDmADhvme7-pU2bx3s7nKX"
  volume="10"
  hand-controls="true"
  position="0 1.5 -2"
  rotation="0 0 0"
  scale="2 2 2"
></script>
```

## Karaoke Mode Example

To use Karaoke mode, simply change the `src` to point to `karaoke.js`. The player will now operate in a turn-based queue mode.

```html
<script
  src="https://vidya.firer.at/karaoke.js"
  instance="my-karaoke-bar"
  volume="10"
  hand-controls="true"
  position="0 1.5 -2"
  rotation="0 0 0"
  scale="2 2 2"
></script>
```

## SideQuest / Altspace Creator SDK (Snippet)

In a Creator SDK world (`Assets/WebRoot/index.html`), add the player as a snippet (see [Getting Started](#getting-started-adding-the-snippet)). This is the code it adds. `karaoke="false"` (the default) runs a shared playlist; `karaoke="true"` runs a singer queue instead. Unity's Inspector shows it as a checkbox.

```html
<!-- snippet section -->
<bs-snippet name="fire-v-player" title="Fire-V-Player" single="true"
  description="Synced YouTube player with an in-world panel. Tick karaoke for a singer queue instead of a shared playlist."
  script="https://vidya.firer.at/snippet.js"
  room=""
  karaoke="false"
  playlist="PLZWiw-xxQ4SPDmADhvme7-pU2bx3s7nKX"
  playlists=""
  youtube=""
  volume="10"
  mute="false"
  captions="true"
  untrusted-links="false"
  mature-links="false"
  ready-delay="8"
  playlist-reset-after=""
  hand-controls="true"
  position="0 1.5 2"
  rotation="0 0 0"
  scale="2"
  resolution="1280"
  space-screen="auto"
  spatial="true"
  spatial-min-distance="5"
  spatial-max-distance="40"
  spatial-toasts="true"
  audio-3d="true"
  audio-position=""
  controls-follow-screen="false"
  button-position="0 0.83 2"
  button-rotation=""
  button-scale="1"
  reload-button="true"
  play-pause-button="true"
  playlist-ui="auto"
  playlist-panel-position="-1.8 1.5 1.85"
  playlist-panel-rotation="0 -20 0"
  playlist-panel-scale="1"
  singer-button-position="0 0 0"
  singer-button-rotation="0 0 0"
  screen-3d="false"
  screen-3d-position="0 0 0"
  screen-3d-rotation="0 180 0"
  screen-3d-shape="flat"
  screen-3d-width="6"
  screen-3d-video="off"
  screen-3d-panel="true">
  <bs-gizmo type="position" attribute="position"/>
  <bs-gizmo type="plane" attribute="position" size="2 1.125" rotation="0 180 0"/>
  <bs-gizmo type="position" attribute="playlist-panel-position"/>
  <bs-gizmo type="plane" attribute="playlist-panel-position" size="1.4 1.2" rotation="0 160 0"/>
  <bs-gizmo type="position" attribute="button-position"/>
  <bs-gizmo type="plane" attribute="button-position" size="1.6 0.35" rotation="0 180 0"/>
</bs-snippet>
<!-- end snippet section -->
```

Settings are the same as the script attributes below, except:

- `position` and `rotation` are **Unity world values**, as for every snippet, so the Scene-view gizmo shows where the screen will be. (Script-tag values use A-Frame axes, where Z is flipped: script `position="0 1.5 -2"` is snippet `position="0 1.5 2"`.)
- `scale` can be a single number. The screen is 1 m wide and 0.5625 m tall at scale 1, at any `resolution`, so the gizmo's `size` should be `scale × 1` by `scale × 0.5625`.
- `karaoke` is a checkbox: ticked (`true`) is karaoke mode, unticked or empty is playlist mode. A hand-written `mode="karaoke"` works too. Both modes use the same settings; `playlist` (the default YouTube playlist) only matters in playlist mode.
- `singer-button-position` and `singer-button-rotation` (karaoke) place the Singers button, a Unity world position and rotation like `button-position`. (The SDK gives it no drag handle; the [live preview](#in-unity) adds one, on the button wherever it really is, while karaoke is on.) `0 0 0` (or empty) means the default: for the position, below and in front of the in-world buttons, placed from them; for the rotation, tilted back 30° and turned with the screen. With `controls-follow-screen="true"` they're offsets from the screen instead. They default to `0 0 0` rather than empty because Unity picks each setting's field from its value: an empty one shows as a single text box instead of X, Y and Z. The `box-trigger-*` settings from the parameter reference work too.
- The room ID is `room`, not `instance`: Unity's BSSnippet component writes its own `instance` attribute. See [Rooms](#rooms) for how the room is picked.
- `playlist-panel-position` and `playlist-panel-rotation` place the in-world panel in the world (Unity values), and it has its own drag handle in the Scene view. Clear `playlist-panel-position` to put the panel beside the screen instead; `playlist-panel-rotation` is then relative to the screen.
- `button-position` is where the in-world buttons go (Unity world position), with its own drag handle. Empty (or `0 0 0`) puts them just under the screen; an empty or `0 0 0` `button-rotation` uses the screen's.
- **More rows of buttons:** `button-2-position` adds a second copy of the row of buttons, with `button-2-rotation` and `button-2-scale` like the first row's; `button-3-position` a third, and so on, by consecutive numbers (a row is made while its position is set, so a missing `button-3-position` means no row 3 or after it). They're for buttons beside a second screen, or on the other side of a room. Every row does the same as the first: the same Playlist (or Singers) button, Reload, Play/Pause for the host, skips, mute and volume, and Mute and Play/Pause show the same picture on every row. Add them to the snippet in `index.html` by hand, as the snippet doesn't list them, for example:

  ```html
  button-2-position="4 1 1"
  button-2-rotation="0 90 0"
  button-2-scale="1"
  ```

  An empty or `0 0 0` rotation uses the screen's, as for the first row. With `controls-follow-screen="true"` they're offsets from the screen too. The [live preview](#in-unity) outlines each row and gives it a drag handle; for the SDK's own blue handle add `<bs-gizmo type="position" attribute="button-2-position"/>` inside the snippet.

  A row's Playlist button opens the panel where the first row's does, unless `playlist-panel-2-position` (for row 2, and so on) gives it a place of its own: the panel's middle, a Unity world position. `playlist-panel-2-rotation` turns it there; empty or `0 0 0` turns it like row 2. Pressing that row's button again closes the panel, and the first row's brings it back beside the screen. For example:

  ```html
  playlist-panel-2-position="5.5 1.5 1"
  playlist-panel-2-rotation="0 90 0"
  ```

  To open the panel in front of a player from your own button anywhere in the world (or on their hand), see [Opening the Playlist Panel](#opening-the-playlist-panel).
- `singer-panel-position` and `singer-panel-rotation` (karaoke): where the Singers button opens the panel, a Unity world position (the panel's middle) and rotation, instead of just above the button. An empty or `0 0 0` rotation uses the screen's. Add them by hand like the rows above. The [live preview](#in-unity) outlines these places (`playlist-panel-2-position`, `singer-panel-position`) at the panel's size.
- `playlist-reset-after` makes changes made in the world to the playlist last only that long once everyone has gone. See [How long a room remembers its playlist](#how-long-a-room-remembers-its-playlist).
- `controls-follow-screen="true"` makes `button-position`, `playlist-panel-position`, `singer-button-position`, `playlist-panel-2-position`, `singer-panel-position` and their rotations offsets from the screen (in the screen's own axes) instead of world values, so the buttons and panel move and turn with the screen. Their drag handles then don't show where they'll be, as a gizmo can only show a setting's own value. For example `button-position="0 -0.67 0"` puts the buttons 0.67 m below the screen's centre.
- `screen-3d="true"` adds a big screen for 3D videos. See [3D Screen](#3d-screen).
- An empty `youtube` uses the default silent video.
- The section between the two comments is read as XML by Unity: quote every attribute, close every element, and write `&` as `&amp;`.

The player builds everything in the world with the BS SDK (`BS.GameObject` and components such as `BS.Browser`), so the page needs no `<a-scene>`; one left over from older versions does no harm. Script-tag positions and rotations still use A-Frame axes (Z flipped from Unity's), as before, so existing script tags keep working.

In these worlds the Playlist button opens an **in-world panel** beside the screen. Its buttons use symbols rather than words where they can, so they read in any language; **ⓘ** (Info) has a legend of what each one means. (The world's UI font has symbols such as ▶ ◀◀ ✓ ✕ ♛ but no colour emoji, so the padlock and speaker are drawn.) Its words come in English, Japanese, Simplified Chinese, French, German, Spanish and Portuguese: pick one under **Settings > Look & language**, remembered on your device (it starts in your device's language when it's one of these). The translations are machine-made, so some are rough, except Japanese and Simplified Chinese, which are corrected by hand throughout.

- **Top row:** the host chip (**♛** and the host's name, with a padlock coloured by who controls the player, see [Who controls the player](#who-controls-the-player); pressing it opens **⚙**), **ⓘ** Info, **⚙** Settings, and the red **✕** to close. While Info or Settings is open, the page's name shows big at the top (**SETTINGS** or **HOW TO USE IT**), the title is just Fire-V-Player (not Fire-V-Player Karaoke), and a coloured **↩ Back** button takes that page's button's place.
- **Playback:** **|◀** previous, **◀◀** / **▶▶** skip back and forward, **❚❚** / **▶** pause and play, **▶|** next, the brown **↻** reload (see [Reloading your screen](#reloading-your-screen)), and **repeat** (host: arrows round a **1**), which plays the same video again each time it ends, for everyone, until the host presses it again. The host can still pick another video, which then repeats, and clearing or replacing the playlist turns it off. On the right, the speaker buttons turn your own volume down (**−**) and up (**+**), with a slider between them that sets it in one go (its number beside it; on a client without the kit's slider, just the number shows there), and mute (the speaker with **✕**, red while muted). Pressing a volume button again quickly moves the volume further each time: 3, 5, then 10 at a time turning it down, and 1, 3, 5, then 10 turning it up. A short pause, or a press the other way, goes back to the small step. The volume buttons under the screen and on the hand controls work the same way.
- **Tabs:** **Playlist** (with **+2** when two videos wait for the host, see below), **Lists** (see [Saved lists](#saved-lists)) and **Search**. Beside them, the magnifying glass finds a video in the playlist: type words from its title, or the name of whoever added it, in the box that takes the tabs' place, and **✕** brings the tabs back. Each video has **▶** play (host), **▶|** play next (host), **⬆** / **⬇** move (host), **✕** remove (host), or **▲** / **▼** to vote when voting is on. Search results have **▶ Now** and **▶| Next** (host) and **+ Add**.

Under the search box are your last five searches (kept on your device; click one to search again, **✕** forgets them) and, in karaoke mode, **+ karaoke**, **+ lyrics**, **+ zoom karaoke** and **+ edkara**, which add that word to the search (the last two are karaoke channels on YouTube, and picking one replaces another), and **+ silence**, which searches for a silent track (to sing with no music, or for a pause between singers). The space's owner can change these with `karaoke-search-options`. Next to the search box, **☎ Phone** gives you a 6-letter code and a QR code: scan the QR with your phone (it opens the page with the code filled in), or open `vidya.firer.at/paste` (your server's `/paste`) and type the code, then send a link or search, and it lands in your own search box in the world. It never adds anything by itself, so you still press Add, and the control and karaoke approval rules still apply. A code works for 10 minutes, only for you, and too many wrong codes from one phone make it wait. Search also accepts a video link, or a playlist link, which asks whether to replace the playlist, add it all, or save it to Lists (see [Saved lists](#saved-lists)). The list scrolls (thumbstick, or drag it), 20 rows at a time; the panel opens at the video that's playing. Beside the tabs, **21-40 / 300** says which rows are shown, **‹** and **›** move to the previous or next 20, **«** and **»** move 100, **⇤** and **⇥** go to the start and end, and **◉ Now** goes back to the video that's playing. (On a client without scroll views, the list shows in pages of 7 and the same buttons turn the pages.) To move the panel, click the bar under it and move: in VR it follows the hand that clicked, on desktop the cursor (the scroll wheel brings it closer or sends it further), and clicking again (in VR, pressing that hand's trigger again) puts it down. Or, in VR, grab the ball under the bar and carry it. Either way the panel stays upright and stays where you leave it. The hand's Playlist button opens it in front of you, karaoke's Singers button opens it just above that button, and the Playlist button by the screen puts it back beside the screen. Only your own panel moves. The panel normally opens on the playlist (not on Settings, Info, Lists or Search), with two exceptions: a link or search sent from your phone while it's closed opens it on Search with what you sent, and switching between playlist and karaoke mode keeps Settings or Info open if one was (Search and Lists go back to the playlist). It fetches the latest playlist from the server each time it opens (**⚙ > ↻ Refresh List** does it again).

**ⓘ** (Info) scrolls: how to use it, the setup guide (a QR code to scan with your phone, and its short link firer.at/fvp) for adding the player to your own world, what each button means, and who controls the player. **⚙** (Settings) scrolls too, and has:

- **♛ Who controls the player** (see [Who controls the player](#who-controls-the-player)), with **♛ Take Over** for anyone else when the host allows it
- **♛ Host controls** (the host only): **Voting** (playlist) or **Auto Advance** (karaoke, starts the next singer when a song ends), **✕ Clear Playlist** (it stays empty, with a **↻ Load Default Playlist** button in its place, until something is added or someone joins the space again, which loads the default playlist; a dropped connection or **Update Now** isn't joining again), **⇄ Shuffle Playlist** (the playing video carries on and goes to the top, with the rest in a random order after it; with voting on, the most votes still play first), **↻ Load Default Playlist**, **★ Save Playlist for Now** (see [Saved lists](#saved-lists)), and **Go to** a time with **◀◀ 30s** / **30s ▶▶**, which move everyone
- **☺ Just for you**: **↻ Reload Video**, **◀◀** / **▶▶** skip, **Auto Sync**, **CC** (closed captions on or off for you, for this visit: each visit starts with the snippet's `captions`), **↻ Refresh List**, **▣** resolution (steps your screen's page through 1280 x 720, 1600 x 900, 1920 x 1080 and 2560 x 1440 (2K), and on PC and PC VR also 3840 x 2160 (4K), then back to the snippet's `resolution`; remembered on your device. Standalone headsets such as Quest stop at 2K, as their browsers struggle with more. Higher is sharper, mostly for 4K and 360 videos, but costs more to draw: at 4K the space itself can run slower while a video plays in the browser, as most that aren't from YouTube do), and, when the snippet has `hand-controls`, **☚** hand controls (moves your hand buttons, see [Hand controls](#hand-controls)). On/off settings show **✓** in green when on and **✕** in grey when off.
- **+ Add by link**: a video (YouTube, Twitch, Vimeo or a direct link, see [Links from other sites](#links-from-other-sites)), or a YouTube playlist or list of links (see [Playlists of links](#playlists-of-links)): **+ Add** adds a video, and asks what to do with a playlist (see [Saved lists](#saved-lists))
- space admins only: **♛ Admin Take Over** (see [Admin Take Over](#admin-take-over)) and the mode switch between playlist and karaoke (see [Switching mode in world](#switching-mode-in-world))

**Updates.** When the player's server gets a new version while someone is in the space, their panel says so, with **Update Now**. It loads the new version and starts the player again for that viewer only, in a few seconds, without leaving the space. The room, the host, and the viewer's volume, mute, captions, lyrics and Auto Sync stay as they were. **✕** puts it off: they get it the next time they join.

While only the host controls the player (see [Who controls the player](#who-controls-the-player)), anyone else's **+ Add** doesn't go straight into the playlist: the video waits after the playlist, on a brown row, until the host presses **✓** (it goes to the end of the playlist) or **✕**. Whoever added it can **✕** it too. The host gets a message when one arrives. Each person can have 3 waiting, and 30 can wait in all. Switching to **Everyone** adds every waiting video.

When someone can't play a video, the panel shows the suggested replacement with **⇄ Replace** (host) and **✕**.

### Who controls the player

The host (**♛**) runs the player for everyone. In **⚙**, the host picks one of three, and the chip at the top of everyone's panel shows which is on:

- **Only the host** (green, closed padlock): only the host changes videos, and videos other people add wait for the host to approve them (in karaoke, only the host starts songs and new songs wait for approval), and nobody can take over while the host is in the space.
- **Everyone** (orange, open padlock): anyone can add videos and save lists for everyone, but only the host can play, skip, move or remove them (in karaoke, anyone can join the queue, and the next singer can start their own song), and the host stays the host: nobody can take over while they're in the space.
- **Everyone + Take Over** (red, open padlock): anyone can press **♛ Take Over** and become the host, and then change anything.

These are the server's lock and Take Over settings, set together, so a locked player can't be left open to Take Over by mistake (a player locked with Take Over on, from before, shows as **Everyone + Take Over**, as anyone can still become the host). When the host leaves the space, Take Over turns on after 42 seconds, so the player is never stuck. Taking over leaves Take Over on, so the new host picks again if they want to keep it.

In karaoke mode the Singers button (and the Join/Leave Queue button) opens the same panel as a **Singers panel**:

- **Now singing** shows who is singing which song. The host and the person singing get **|◀** (start the song again) and **■** (stop it).
- **♪ Singers** is the queue. The host can **▶ Sing** anyone (start their song), move singers **⬆** / **⬇** and **✕** remove them, and anyone can **✕ Leave**.
- With control on **Everyone**, the singer at the top can start their own song with **▶ Sing**, but only when no song is playing, so nobody can cut into someone else's song. Otherwise only the host can start songs.
- **Search Songs** looks on **YouTube**, **SoundCloud**, **Audiomack**, **Audius**, **Archive Music**, **BeatSaver**, **Hayasaka** or **Monochrome**, from the button beside the search box. None but YouTube depends on YouTube, so they play when it doesn't. For well-known songs, and karaoke versions of them, try **Audiomack** first. See [Music sites](#music-sites).
- When only the host controls it, other people can still pick a song with **♪ Sing It**. It waits in the queue until the host presses **✓** (approve) or **✕** (reject). Switching to **Everyone** approves every waiting song.
- **+ Search Songs** finds a song (or takes a pasted video link). **▶ Preview** plays the song on the main screen just for you (with **◀◀**, **▶▶**, **♪ Sing It** and **■ Stop** on the panel), so you can check that it loads and has lyrics before adding it; **■ Stop**, **♪ Sing It** or closing the panel returns your screen to the room's song. **♪ Sing It** adds you to the queue with that song. You can be in the queue once.
- **⚙** has who controls the player, the host controls (Auto Advance, which starts the next singer when a song ends), and your own player's skip, Auto Sync and CC.

Whoever runs the karaoke should take over the player first, as only the host can start other people's songs.

### Lyrics

Songs get timed lyrics from [LRCLIB](https://lrclib.net/), a free lyrics database, over the bottom of the screen: the line being sung, with the next one under it. They're found by the video's title and length, so they work for a song from any site that isn't live. Where LRCLIB has each word's time, the words change colour as they're sung (on the browser page). They take the place of the video's own captions while they show.

- By themselves, they show in **karaoke**, unless the video's title says it has the words in it already ("karaoke", "lyrics", "sing along"), and on songs from **BeatSaver**, **SoundCloud**, **Audiomack**, **Audius**, **Hayasaka** and **Monochrome** everywhere. In karaoke they show on any sound file too, whatever its title says, as it has no picture for words to be in.
- **⚙ > Just for you > Lyrics** changes that for you, for this visit: **Karaoke only**, **On** (any song) or **Off**.
- **Before you sing:** press **▶ Preview** on a song and the lyrics bar shows under the preview, for you alone. **Sooner** and **Later** move the words, in 0.25s and 2s steps, **Other lyrics** and **Pick lyrics** change them, and **Reset** goes back to the best match. **♪ Sing It** takes the song into the queue with the words as you left them, so they're right for everyone from the first line.
- The bar says which site the words are from, **LRCLIB** or **lrcmux**. While you sing it says so too.
- When the words come ahead of or behind the voice, whoever is **singing** can move them for everyone: **Sooner 0.25s** and **Later 0.25s** are on a bar under the playback buttons while they sing, with how far the words are moved.
- When they're another song's words, **Other lyrics** on that bar takes the next match, and **Pick lyrics** lists all that fit, from LRCLIB and lrcmux, each with its artist, length and first line. Press one and everyone sees it.
- **⚙ > Lyrics (everyone)** has the same, with **2s** steps for a video that starts with an intro the song doesn't have. In karaoke only the singer has it, not the host, so nobody else can throw their words off. Outside karaoke it's the host's. **Reset** goes back to the best match, unmoved.
- A correction is remembered for **30 days**, so the next time that video is previewed or played, in any room, it starts with it. It has to be left alone for 20 seconds as the song plays, and one that moves the words by more than 15 seconds isn't remembered. **Reset**, left alone the same way, forgets it.

A song LRCLIB doesn't have, or has only without times, is looked up on [lrcmux](https://lrcmux.dev/), which searches several other lyrics sites. That needs a title of the form "Artist - Song". The name shown as a song starts says which of the two its words are from. A song neither has shows none. Mixcloud's shows never have any, as they're hours of mixed songs.

### Music sites

Songs that don't come from YouTube. Nobody needs to log in to any of these.

- **am-hook and Fantastic** (experimental, in-world screen only) accept pasted song links from `music.zhaarey.cn` and `music.1412520.xyz`. Recognized song links work with both `untrusted-links` and `mature-links` off. Songs can contain explicit lyrics and artwork. Each viewer loads the site's own song page, so availability can vary. There is no iframe or preview fallback.
- **Audiomack**: has most well-known songs in full, and many karaoke versions. Its songs only play on the screen in a world. A few aren't allowed in every country.
- **SoundCloud**: anyone's uploads, covers, remixes and karaoke versions included. Most official uploads by record labels either play only 30 seconds (a message says so) or are copy-protected, which only plays where the screen's browser has Widevine (the screen says so when it doesn't). Another upload of the same song usually plays.
- **Audius**: independent artists, in full.
- **Hayasaka**: JioSaavn's songs — Bollywood and Indian music, in full, with their covers. Karaoke versions of them are rare, so most of its songs are for regular playlists.
- **Monochrome**: songs from monochrome.st, in full, with their covers. Its sound is behind a short Cloudflare check, which may show a box to tick the first time a song plays. **It's unreliable**: sometimes nothing plays, on its own site either, and the panel says so while it's picked. If a song doesn't play, use another site.
- **Archive Music**: music people have uploaded to the Internet Archive, some karaoke packs among it. Each song in an album or pack is listed on its own.
- **BeatSaver**: the songs of Beat Saber's custom maps. The full recordings, singer included.
- **Mixcloud** (not in karaoke): DJ sets and radio shows, often hours long. Mixcloud doesn't let some of them skip back.

SoundCloud and Audiomack are searched on their own sites, as their search isn't open to other sites. **Search** opens the site's results in a window beside the panel. Press a song's name there to open its page, and the panel and a bar on the page offer to add it. In karaoke, **+ Add** makes it the search result instead, with its **▶ Preview** and **♪ Sing It**. Where the window can't open, paste the song's link into the search box.

### Hand controls

With `hand-controls="true"`, each player gets seven buttons that go with them: mute, volume down and up, reload (see [Reloading your screen](#reloading-your-screen)), skip back and forward, and the Playlist (or Singers) panel (unless the snippet has `hand-controls-playlist="false"`), with a volume bar under them: ten blocks, each setting your volume (the fifth to 50%, the last to 100%), lit up to where it is (grey while you're muted). Pressing a block while you're muted unmutes you at that block's volume. Otherwise, pressing the first block when your volume is above 0% and no more than 10% turns it right down; at 0% it sets 10%. **⚙ > ☚** (hand controls) in the panel moves them, one place per click, and your choice is remembered on your device:

- **Left Wrist**: on the back of the left wrist (the default in VR). VR only.
- **Right Wrist**: the same on the right wrist, for when another menu is on your left hand. VR only.
- **In View**: at the bottom right of what you see, wherever you look.
- **Big View Corner**: big, in the bottom right corner of your window (the default on desktop, where you can't turn your hand to see the buttons). Desktop only.
- **View Corner**: the same corner, but smaller and out of the way. Desktop only.
- **In Front**: left in the world just in front of you, facing you. Choose it again later to bring them to where you are now.
- **Off**: no hand buttons.

The button only offers the places you can see: in VR the wrists but not the window's corners, which a headset has no edges for, and on desktop the corners but not the wrists. A client that doesn't say whether it's in VR gets the VR places, as does a standalone headset (Quest, Pico) whatever it says.

`hand-controls-place` sets where they start for players who haven't chosen. A place a player can't see starts them at the default for their device instead.

The volume buttons are on the top row and Reload is at the far end of the bottom row, so reaching for the volume doesn't reload your screen. The orange button on the left folds the others away, leaving just that one button, and brings them back. Folded or not is remembered on your device.

If you turn hand controls off (or leave their Playlist button out) and want your own button on a hand or anywhere in the world to open the panel in front of whoever presses it, call `FireVPlayer.openPlaylist()` — see [Opening the Playlist Panel](#opening-the-playlist-panel).

### Reloading your screen

When a video or stream freezes or won't load for you, **Reload** (the circular arrow under the screen and on the hand controls, the panel's brown **↻** beside the playback controls, or **⚙ > ↻ Reload Video**) builds your own screen again. The video starts again at the same point as everyone else's, as when someone joins late. Nobody else's screen changes, so the host doesn't need to switch videos back and forth to fix it for you.

### When something goes wrong

When the player has to do something you'd want to know about, it says so at the bottom of the panel and on the screen. For example: a video moved from the world's video player to the browser, and why; YouTube stopping a video and the player loading it again; or a lower quality after it kept stalling.

The panel's **Info** view ends with **What the player is doing**: the player's last 40 log lines, newest at the top, in a box of their own that scrolls (so scrolling the page doesn't carry Share Log out of sight), which you can read without the developer tools. **Share Log** sends the log to the player's server and shows a short address, such as `vidya.firer.at/log/ABC123`. Send that address to whoever runs that server; **Open** opens it in your browser. Sharing needs no password (only a server on `https`, or on the same computer, so the log is never sent unencrypted), but reading a shared log needs the server's admin password (see [DEPLOYMENT.md](DEPLOYMENT.md)), as it says who shared it, who the host is, which room and world it was, and the full link of what was playing. It holds no other scripts' lines, and it's kept for a week when the server has a database. Without one, logs are kept in the server's memory: all of them go when the server restarts, and only the newest 500 are kept, so an address can stop working sooner. Each IP address can share 10 logs an hour, shared by everyone on that address, and a share the server couldn't keep still counts towards it.

**"YouTube is blocking this video for you because it thinks your connection is a bot."** YouTube distrusts that viewer's internet connection, not the video, so it still plays for everyone else. Any of these may help, and it's worth trying more than one:

- Turn off IPv6, in the device's network settings or on the router. This fixed it for one viewer who had been blocked for a week.
- Switch to a phone hotspot or another network.
- Change your IP address or location: restarting the router sometimes gives you a new address.
- Use a VPN.
- If you already use a VPN, turn it off or pick another location, as YouTube distrusts many VPN addresses.

### Saved lists

The panel's **Lists** tab shows the snippet's playlists: the default `playlist` first, then each one in `playlists`, a comma separated list of YouTube playlists and [playlists of links](#playlists-of-links), up to 10 in all:

```html
playlists="PLZWiw-xxQ4SPDmADhvme7-pU2bx3s7nKX, https://docs.google.com/document/d/<id>/edit, https://example.com/friday.m3u"
```

A YouTube playlist can be its ID or any link with `list=` in it, including a video in a playlist (`https://www.youtube.com/watch?v=...&list=PL...` loads the whole playlist). Playlists (`PL...`), albums (`OLAK5uy_...`) and a channel's uploads (`UU...`) work; mixes (`RD...`) don't, as they have no fixed list.

`playlists` can also hold single videos and streams, each shown as a list of one, which is handy for examples such as a YouTube live stream or a VRCDN stream:

```html
playlists="PLZWiw-xxQ4SPDmADhvme7-pU2bx3s7nKX, https://www.youtube.com/watch?v=jfKfPfyJRdk, https://stream.vrcdn.live/live/vrcdn.live.ts"
```

Each shows its name and how many videos it has. **▼ Open** lists its videos under it, each with **+ Add** (and, for the host, **▶ Now** and **▶| Next**, or **▶** when it's already in the playlist). **+ All** adds every video to the end of the playlist, skipping ones already in it, and **⇄ Replace** (host) makes the list the playlist. Adding follows the usual rules (see [Who controls the player](#who-controls-the-player)): while control is on **Everyone**, anyone can use **+ Add** and **+ All**. Otherwise **+ Add** from anyone but the host waits for the host to approve it, and **+ All** is the host's only.

Lists can also be saved from inside the world. Pasting a YouTube playlist or a list of links into **Search** or **⚙ > + Add by link** asks what to do with it: **⇄ Replace Playlist** (host), **+ Add All to End**, **★ Save for Everyone**, **☆ Save for Me**, or **+ Just This Video** for a video link inside a playlist.

- **★ Save for Everyone** adds it to the room's shared lists, marked **(shared)** with who saved it. The server checks the list works first, keeps it with the playlist (so it's still there next time), and shows it to everyone in the room straight away. Saving and removing (**✕**) follow the same rules as adding. A room keeps up to 50.
- **☆ Save for Me** keeps it only on your device, for this world, marked **(mine)**. **★ Share** turns it into a shared list, and **✕** takes it out.

**★ Save Playlist for Now**, in **⚙ > Host controls** (host), puts a copy of the room's playlist as it is in Lists, marked **(temporary)**, with the day and time it was saved. Everyone in the room can open it and add from it, like any other list, but don't count on it staying: it is only in that room, any host can take it out with **✕**, and it goes when nobody has used the room for a week. A room keeps up to 3. For a list that stays, use a YouTube playlist or a [list of links](#playlists-of-links).

The snippet's lists come first, then the shared ones, then your own.

The server keeps what it read from a list for 5 minutes, so a change to the file shows after that.

### Playlists of links

`playlist`, `playlists` and **Load Playlist** also take a link to a list of videos from anywhere, instead of a YouTube playlist:

- **A text file of links**, one per line, as a `.txt` or `.m3u` file at a direct link, on Dropbox (its share link), on Google Drive (its share link), or as a Google Doc (its share link; the server reads it as text). It must be shared so anyone with the link can see it.
- **A Google Drive folder** shared with anyone who has the link: every video directly inside it, sorted by name. Subfolders are skipped.
- **An archive.org item** (`https://archive.org/details/<id>`): its videos (an MP4 of each when there is one).
- **A Library of Congress free-to-use page**, such as [Public Domain Films from the National Film Registry](https://www.loc.gov/free-to-use/public-domain-films-from-the-national-film-registry/): its films (see [Library of Congress films](#library-of-congress-films)).
- **An ESO or ESA/Hubble archive page**, such as ESO's [Fulldome](https://www.eso.org/public/videos/archive/category/fulldome/) category, another category, or a search (`https://www.eso.org/public/videos/?search=<words>`): its first 100 videos (see [ESO and ESA/Hubble videos](#eso-and-esahubble-videos)).

For a working example, see [`public/assets/example-playlist.txt`](public/assets/example-playlist.txt): a YouTube live stream, a Twitch channel, a VRCDN stream, HLS and DASH streams, video files in several formats (MP4, WebM, MOV, OGV, MPEG-TS; H.264, H.265, VP8, AV1, Theora), audio files (Ogg Vorbis, Opus, MP3, M4A, WAV, FLAC) and a Library of Congress film, so it doubles as a set of test streams for what plays where. [`public/assets/showcase-playlist.txt`](public/assets/showcase-playlist.txt) is a list of free videos for each kind of Video Screen (fulldome shows for domes, 360 videos for spheres, 3D films, things on black for holograms, open movies), each titled with the screen it suits. The example snippet uses it, and the National Film Registry page, as `playlists="PLZWiw-xxQ4SPDmADhvme7-pU2bx3s7nKX, https://vidya.firer.at/assets/example-playlist.txt, https://www.loc.gov/free-to-use/public-domain-films-from-the-national-film-registry/"`.

A list file can mix every source the player plays: YouTube videos, YouTube playlists (each is expanded), Twitch, Vimeo, VDO.Ninja, HLS and VRCDN streams, video and audio files, Google Drive and Dropbox files, archive.org items, Library of Congress films and ESO videos. Blank lines and lines starting with `#` are ignored. Text after a link on the same line, or an m3u `#EXTINF:<seconds>,<title>` line above it, becomes that video's title, and `#PLAYLIST:<name>` names the list (otherwise it's named after the file).

```text
#PLAYLIST:Friday night
https://youtu.be/aqz-KE-bpKQ
https://www.youtube.com/playlist?list=PLZWiw-xxQ4SPDmADhvme7-pU2bx3s7nKX
https://www.dropbox.com/scl/fi/<id>/opening.mp4?rlkey=<key>&dl=0 Opening night
#EXTINF:0,Q&A
https://drive.google.com/file/d/<id>/view
https://www.twitch.tv/<channel>
https://archive.org/details/Popeye_forPresident
```

A list gives at most 300 videos (500 for a YouTube playlist), from at most 300 lines, and the file can be up to 256 KB. Lines that can't be played (a deleted video, a web page, a Vimeo video that can't be embedded) are skipped, and so are links from other sites when `untrusted-links` is off (see [Links from other sites](#links-from-other-sites)); the panel says how many. The first load of a list with many YouTube links takes a while, as each one is looked up for its title and length. Links to the server's own network (`localhost`, private addresses) are refused.

### Links from other sites

Search (and add by link) takes more than YouTube links. Paste one and it shows as a single result to add or play.

The button beside the search box shows the site being searched. Press it for a grid of all the sites, in **Video**, **Music** and **Radio** sections, each site with its icon, and press one to pick it:

- **Video**: **YouTube**, **Twitch**, **Vimeo**, **Tubi**, **Archive Films** (the Internet Archive's public-domain films and TV), **Library of Congress** (its films), **NASA+**, **ESO** (all of ESO's videos), **ESO Fulldome** (only its fulldome videos, for planetarium domes), **PeerTube** (over a thousand separate video sites run by their own communities, searched together), **Owncast** (live streams on their streamers' own sites; search `owncast` to see all that are on now), and **Bilibili** where the world allows titles for adults (see [Titles for adults](#titles-for-adults)).
- **Music** (see [Music sites](#music-sites)): **SoundCloud**, **Audiomack**, **Audius**, **Archive Music**, **BeatSaver**, **Mixcloud**, **Hayasaka** and **Monochrome**.
- **Radio** (see [Internet radio](#internet-radio)): **Shoutcast** (internet radio stations, by name, genre or what they're playing), **Radio Browser** (a community directory of radio stations, by name or genre), **SomaFM** (SomaFM's own channels; search `somafm` to see them all), **internet-radio.com** (its directory of stations, by name, genre or what they're playing), **Rcast** and **OndaCast**.
- **Screen Share**, where the world allows links from any site (`untrusted-links`).

SoundCloud, Audiomack, Twitch, Vimeo, the Library of Congress, Bilibili, Rcast and OndaCast are searched on their own sites, in the **Browse** window beside the panel.

In the panel, Tubi is searched from your own device, as Tubi's own site searches, through a small hidden browser on tubitv.com (made the first time it's needed, so the first search takes several seconds). Tubi only serves some countries, and the server may be in another, so this works wherever Tubi works for you. If your device can't (or finds nothing), the server searches instead: Tubi has no public search, so the server looks through the titles in Tubi's categories (a couple of thousand); its first search after it starts takes several seconds while it reads them, and later ones are instant for six hours.

A Tubi series in the panel's results has **▼ Episodes**, which opens its episodes in the Lists tab, season 1 first, each titled with its season and number (`S01:E03 - ...`): add the ones you want, play one now or next, or add them all with **+ All**. Episodes are listed across all the seasons, up to 300 in all, when Tubi's page lists every season; when it doesn't, only the first season is listed, at most its first 20 episodes, and the list says it's incomplete. Some episodes may show without their details (a title from their season and number) until they're looked up.

**Browse** (in the panel, beside the search box) opens the picked site in a browser window beside the panel, to look around it as you would on a computer. Every site in the grid has it except **Screen Share**. Open a video's, song's, film's or station's own page, and a bar on the page and the panel offer to add it. The bar's **←** goes back to the page before, such as your search results. Links and searches a site opens in a new tab (Bilibili does) open in the same window. So does playing something from a list: whatever plays aloud on the page is offered, without opening its own page, and the offer follows the site on to its next song. (SoundCloud, Mixcloud and JioSaavn may ask you to sign in instead of playing a song; pressing its play button offers it all the same, as the player needs no account.) On Shoutcast and internet-radio.com, pressing Play on a station does it too, as do Shoutcast's download links. A few work a little differently:

- A **Tubi** series opens its episodes in Lists.
- An **Internet Archive** item with several songs has **Pick Songs**, which lists them in Search. Collections aren't offered, only what's in them.
- **PeerTube** opens Sepia Search, which searches all of PeerTube's sites. Each video opens on its own site.
- **Owncast** opens its directory, which shows who is live. Each stream opens on its own site.
- **Hayasaka** opens JioSaavn's site, as its songs are JioSaavn's and only JioSaavn has a page for each.
- Some sites may ask you to accept cookies, or check that you're not a robot, first. The player's own screen does the same for YouTube, Twitch, SoundCloud, Mixcloud and Vimeo: when one doesn't start, your screen becomes one you can click, to answer what the site asks.

The window moves with the panel, and closes when the panel does or with **✕ Close Browser**. The site's own player plays in the window too, so pause it there if you only wanted to look.

Tubi categories (`https://tubitv.com/category/westerns`), Tubi series and NASA+ series (`https://plus.nasa.gov/video_series/<name>/`) work as lists in `playlist`, `playlists`, **Load Playlist** and list files (see [Playlists of links](#playlists-of-links)), so they can be browsed from the Lists tab. A category list has its films, not its series.

These always work, as the sites moderate what's on them:

| Link | Example | Notes |
|---|---|---|
| Twitch channel | `https://www.twitch.tv/<channel>` | Live, so it plays until someone skips. Seek and skip do nothing. It starts muted, as Twitch won't start with sound on its own, and the sound comes on a moment later once it's playing. If it still hasn't started after a few seconds, the player reloads it once, then clicks the screen for you (a few tries at most). |
| Twitch video (VOD) | `https://www.twitch.tv/videos/<id>` | Stays in sync like YouTube. |
| Twitch clip | `https://www.twitch.tv/<channel>/clip/<id>` or `https://clips.twitch.tv/<id>` | Twitch's clip player can't be controlled, so clips aren't kept in sync, volume, mute and the `spatial` fade don't change them, and each gets 60 seconds (the longest a clip can be) before the playlist moves on. |
| Vimeo | `https://vimeo.com/<id>` | Only videos whose owner allows embedding on other sites. |
| BeatSaver song | `https://beatsaver.com/maps/<id>` | The song in a Beat Saber map, with its cover on the screen. Stays in sync like YouTube. See [Lyrics](#lyrics). |
| Audiomack song | `https://audiomack.com/<artist>/song/<song>` | Plays in Audiomack's own player, as the screen itself, so only in a world. Stays in sync like YouTube. See [Music sites](#music-sites). |
| SoundCloud song | `https://soundcloud.com/<artist>/<song>` | Plays in SoundCloud's own player, and stays in sync. Most official uploads don't play in full: see [Music sites](#music-sites). |
| Audius song | `https://audius.co/<artist>/<song>` | With its cover on the screen. Stays in sync like YouTube. |
| Hayasaka song | `https://www.jiosaavn.com/song/<name>/<id>` | JioSaavn's song, with its cover on the screen. Stays in sync like YouTube. See [Music sites](#music-sites). |
| am-hook or Fantastic song | [am-hook example](https://music.zhaarey.cn/https://music.apple.com/us/song/blinding-lights/1499378607) or [Fantastic example](https://music.1412520.xyz/https://music.apple.com/us/album/after-hours/1499378108?i=1499378607) | Paste a song page or an album link with a single `?i=<song ID>`. See [Music sites](#music-sites). |
| Monochrome song | `https://monochrome.st/track/<id>` | Monochrome's song, with its cover on the screen. See [Music sites](#music-sites). |
| Mixcloud show | `https://www.mixcloud.com/<name>/<show>/` | Plays in Mixcloud's own player, and stays in sync. |
| Tubi movie or episode | `https://tubitv.com/movies/<id>/<name>`, `https://tubitv.com/tv-shows/<id>/<name>` | Free films and TV, with Tubi's ads left out. Stays in sync like YouTube. Titles Tubi only offers with copy protection (DRM) or to signed-in viewers say so instead of playing. In a world, each viewer's own device looks up the stream (and a series' episodes), as YouTube's are, so it plays wherever Tubi works for that viewer; the server looks it up when their device can't, and then Tubi's catalogue depends on the country the server is in. |
| Tubi series | `https://tubitv.com/series/<id>/<name>` | Pasted into search, lists every episode. As a list (see below) it opens its episodes. |
| Shoutcast station | `https://directory.shoutcast.com/sbin/tunein-station.m3u?id=<id>` (or `.pls`, `.xspf`) | An internet radio station from Shoutcast's directory: its download links work, any of the three. Live, so it plays until someone skips. See [Internet radio](#internet-radio). |
| Radio Browser station | `https://www.radio-browser.info/history/<id>` | A station from Radio Browser's directory. See [Internet radio](#internet-radio). |
| SomaFM channel | `https://somafm.com/<channel>/`, `https://api.somafm.com/<channel>.pls` | See [Internet radio](#internet-radio). |
| internet-radio.com station | `https://www.internet-radio.com/station/<name>/` | A station from internet-radio.com's directory. See [Internet radio](#internet-radio). |
| rcast.net station | `https://www.rcast.net/dir/<number>/<name>` | A station from rcast.net's directory. See [Internet radio](#internet-radio). |
| Radio Monte Carlo station | `https://www.radiomontecarlo.net/web-radio/<name>/`, `https://www.radiomontecarlo.net/playlist/<name>/`, `https://www.radiomontecarlo.net/radio-onair/` | One of Radio Monte Carlo's web radios, or its main station. See [Internet radio](#internet-radio). |
| OndaCast station | `https://ondacast.com/station/<name>` | A station from OndaCast's directory. See [Internet radio](#internet-radio). |
| NASA+ video | `https://plus.nasa.gov/video/<name>/` | NASA's own videos. Stays in sync like YouTube. |
| Bilibili video | `https://www.bilibili.com/video/<BV id>/` (also `/en/video/...`, `/zh-Hans/video/...`, `?p=<part>` for one part of a video in several, `av` ids, and `player.bilibili.com/player.html?bvid=<BV id>`) | Only where the world allows titles for adults, as Bilibili's videos have no ratings: see [Titles for adults](#titles-for-adults). Plays in Bilibili's own player, at the quality it offers viewers who aren't signed in (360p or 480p), with its comments (danmaku), controls and title hidden. In a world, Bilibili's player page is the screen itself (in the player page's place, so still one browser), and a script on it plays, pauses, seeks and sets the volume, so it stays in sync like YouTube, and second screens show it. Nobody's click on the screen pauses it for them alone. Outside a world, or if Bilibili's page doesn't load as the screen in time, it plays in a frame inside the player page, which takes no commands: the screen keeps the time itself, pausing stops it and shows its picture, playing, seeking and muting load it again at the right time, and its sound can be muted but not turned down. On a phone, Bilibili gives its mobile player there, which waits for a tap and starts from the beginning. Short `b23.tv` links aren't recognised: open one and paste the video's own link. |
| Bilibili video through biliplayer | `https://biliplayer.91vrchat.com/player/?url=https://www.bilibili.com/video/<BV id>` | A service made for VRChat that answers with the video's own .mp4 on Bilibili's servers, at a higher quality than Bilibili's embed player gives (it looks the video up with its own Bilibili account). Plays as a video file from another site, so only where `untrusted-links` is on, and in a world on the world's video player: it syncs, pauses, seeks and takes the volume like any file. Each viewer's device asks the service when it plays, so the service sees their address. Its title, picture and length come from the Bilibili page. |
| Bilibili video through btv.rspark.cn | `https://btv.rspark.cn/<BV id>` or `https://btv.rspark.cn/?url=https://www.bilibili.com/video/<BV id>` | Another service like biliplayer, which gives the same .mp4 and plays the same way (only where `untrusted-links` is on). Useful when biliplayer is down. |
| PeerTube video | `https://<site>/w/<id>`, `https://<site>/videos/watch/<id>` | Plays from its own site, and stays in sync like YouTube. A live stream plays until someone skips. Anyone can run a PeerTube site, so only the ones in [PeerTube's public directory](https://instances.joinpeertube.org) play, which is checked by the server each time. Some sites are small, so a video may start slowly or its site may be down. Videos their site marks as sensitive need `mature-links`: see [Titles for adults](#titles-for-adults). |
| Owncast stream | `https://<site>` (the stream's own site) | Live, so it plays until someone skips. Seek does nothing. Nothing in the address says it's Owncast, so the server looks it up in [Owncast's directory](https://owncast.directory): only streams listed there can be added this way. Once added, the link ends in `#owncast`. One that isn't live says so. Streams the directory marks as sensitive need `mature-links`: see [Titles for adults](#titles-for-adults). |
| Streamable clip | `https://streamable.com/<code>` | By link only, as Streamable has no search. Plays in Streamable's own player, and stays in sync like YouTube. Many clips are removed after a while, so an old link may stop working. |
| ESO or ESA/Hubble video | `https://www.eso.org/public/videos/eso-jcmw/`, `https://esahubble.org/videos/dome_iya2009/` | Astronomy videos and planetarium shows, played from the site's own MP4. Stays in sync like YouTube. See [ESO and ESA/Hubble videos](#eso-and-esahubble-videos). |
| Library of Congress film | `https://www.loc.gov/item/mbrs01836081/` | Public-domain films, played from the Library's own video file. Stays in sync like YouTube. See [Library of Congress films](#library-of-congress-films). |

#### Titles for adults

Tubi and the Internet Archive have films for adults among the rest, and neither asks for a viewer's age. Bilibili's videos have no ratings at all. They only play where the snippet has `mature-links="true"` (or `untrusted-links="true"`, which allows them too: a file from any site has no rating to check, so anyone could share one anyway); by default they're left out of searches and lists (a note under the search results says how many were hidden), can't be added, and don't play.

- **Tubi:** by the title's rating. G, PG, PG-13, TV-Y, TV-Y7, TV-G, TV-PG and TV-14 play anywhere; R, NC-17, TV-MA and titles that aren't rated need `mature-links`. A series rated TV-MA has all its episodes left out, whatever an episode's own rating.
- **PeerTube:** by its site's own mark for sensitive videos, which whoever posts a video (or runs the site) sets. Marked videos are never in the search results; a link to one needs `mature-links`.
- **Owncast:** by the directory's own mark for sensitive streams. Marked streams are left out of searches, and can't be added or played, without `mature-links`.
- **Bilibili:** it has no ratings, so every Bilibili video needs `mature-links`.
- **Internet Archive:** its music only needs `mature-links` when it's marked as for adults. Its films have no ratings, so the server goes by what it knows of the item. An item needs `mature-links` when it isn't in one of the curated film and TV collections that **Archive Films** searches (anyone can upload anywhere else), when the Archive itself marks it as adult, or when its title, subjects or description use an adult film's words (stag film, nudity, striptease, sexploitation and the like). This catches nearly all of them, but not every one, and it leaves out a few classics too ("Lady of Burlesque").

**Browse** opens Tubi's site whatever the setting, as only the viewer who opened it sees it, but a title for adults found there can't be added to the playlist without `mature-links`.

Each viewer's own world must allow them for them to play on their screen, as with `untrusted-links`.

#### Internet radio

Radio stations play in the browser screen, as sound only (the screen stays dark), and are live: each plays until someone skips, with no pause or seek. A station keeps the link it was added by, and the server looks up its stream each time it plays, as stations move their streams now and then.

- **Shoutcast**: search its directory with the **Shoutcast** search source, pick a station on its site with **Browse**, or paste a station's download link (`https://directory.shoutcast.com/sbin/tunein-station.m3u?id=<id>`, or the `.pls` or `.xspf` one). Many of its stations only stream over http, so they can't play here (see below).
- **Radio Browser**: search it with the **Radio Browser** search source, or paste a station's page (`https://www.radio-browser.info/history/<id>`). Only stations that stream over https are listed (all of them when the server's relay is on), most listened to first.
- **SomaFM**: search its channels with the **SomaFM** search source, or paste a channel's page (`https://somafm.com/groovesalad/`) or playlist (`https://api.somafm.com/groovesalad.pls`). All its channels stream over https.
- **internet-radio.com**: search its directory with the **internet-radio.com** search source (3 letters or more; a genre's name, such as `jazz`, lists that genre's stations), pick a station on its site with **Browse**, or paste a station's page (`https://www.internet-radio.com/station/<name>/`). Most of the stations it hosts stream over https. Some of the stations it lists aren't hosted there and have no page, so they're kept by their stream's address, marked `#internet-radio` (`http://host:8000/;#internet-radio`). They work in any world too, as a station only ever plays as sound: the server only plays an address that sends sound or a radio playlist, and the screen shows the station's card, never a picture.
- **rcast.net**: paste a station's page (`https://www.rcast.net/dir/270598/rmcacoustic`). It plays from rcast.net's own https stream for the station.
- **Radio Monte Carlo**: paste a web radio's page (`https://www.radiomontecarlo.net/web-radio/radio-monte-carlo-hits/`), its playlist page (`https://www.radiomontecarlo.net/playlist/<name>/`) or the live page (`https://www.radiomontecarlo.net/radio-onair/`). The server reads the page for the stream its own player plays (`https://icy.unitedradio.it/...`). A playlist page plays the web radio of the same name, or the main station when there's none (the main station's shows have playlist pages too, such as `playlist/monte-carlo-nights/`).
- **OndaCast**: paste a station's page (`https://ondacast.com/station/spoon-radio-acoustic-rock`, or one under a language, such as `/fr/station/...`). The server asks OndaCast for the station's name and stream; its song comes from the stream, as for other stations (Spoon Radio's from Spoon Radio's site).
- Shoutcast's, Radio Browser's, internet-radio.com's, rcast.net's and OndaCast's stations, Radio Monte Carlo's and SomaFM's channels are allowed in any world, like the sites above (they don't need `untrusted-links`). Whether one can play depends on its stream (see below).
- **Other stations** (with `untrusted-links`): a link to a `.pls` or `.xspf` playlist, a `.m3u` with the station's stream in it, or the stream's own address. A `.m3u` is also how lists of videos are written, so the server reads it to tell which it is. In the panel, a pasted link that turns out to be one station (its `.m3u`, or the stream's own address, such as `https://free.rcast.net/270598`) shows as that station's search result, to add like any other; as a list (in the `playlists` setting, or **Load Playlist**) it's a list of one station. A link with no file name the player knows (a stream at `http://host:8000/`) works in search, where the server finds it's a station from what it sends. A live stream at a sound file's address (`.mp3`, `.aac` and the like, such as `https://spoonradioacousticrock.ice.infomaniak.ch/spoon-acousticrock-hd.aac`), over http or https, is added as a station too, named by the stream when it gives a name: it plays live, with the station's card and its song on the screen instead of a black picture. A recording at such an address stays a file, so it can be sought. One added before this plays as a file until it's added again.

Most stations stream over plain `http://`, which the player page can't load, as it is served over `https://`. The server tries the station's `https://` address, and plays it straight from the station when it answers there. A station that only streams over http says it can't play, unless the server's host has turned on its radio relay (see [Internet radio relay](DEPLOYMENT.md#internet-radio-relay)); the main server doesn't. Even with the relay on, a station that streams only over http as HLS (an `.m3u8` playlist) can't play, as the relay passes on sound, not playlists.

**What's playing:** many stations send the song they're playing inside their stream (Shoutcast and Icecast servers' ICY metadata, usually "Artist - Title"). While a room plays such a station, the server reads it every 15 seconds (or, for a station whose own site says when the song ends, just after it ends) and the song shows under the station's name, in the panel (**♪ On air: ...**) and on the screen's station card, and changes when the song does. This works for any kind of station above, and for a live sound stream played as a file (such as `https://icy.unitedradio.it/RMC.aac`, if it was added before it became a station), in the panel. **Spoon Radio**'s channels (their streams, such as `https://spoonradioacousticrock.ice.infomaniak.ch/spoon-acousticrock-hd.aac`) are looked up on Spoon Radio's site instead, which gives the artist, the title and when the song ends. A station that doesn't send its song shows nothing more. Neither do Radio Monte Carlo's web radios (and rcast.net's copies of them, such as RMC Acoustic): their servers keep sending the song they had when they started, hours or days ago, never the one playing, so a song dated that far from now isn't shown. Its main station's stream (`RMC.aac`, also what `radio-onair/` plays) sends the right one. The server only reads it while someone is in the room and the station isn't paused, reads each station's link at most once every 12 seconds however many rooms play it (two different links to the same station are read apart), and asks again only after 5 minutes when its streams have no song titles at all (no ICY metadata) or only an out-of-date one (see below); one that has them but sends an empty title just now is asked again in 15 seconds, as is one that couldn't be read, and each read takes a few kilobytes of the stream and gives up after 10 seconds. The song is the station's own text, as it sends it: some (Radio Monte Carlo's) send the artist and title in either order, and some send an advert between songs. One that sends only the station's own name (Radio Monte Carlo does between songs) shows nothing for that while.

#### Library of Congress films

The Library of Congress's films play from its own video files (`https://tile.loc.gov/.../<number>.mp4`, MP4 with H.264 video). Any of these links work, in search, **Load Playlist** and list files:

- the film's page: `https://www.loc.gov/item/<id>/` (or `https://lccn.loc.gov/<id>`);
- its permanent link (handle): `http://hdl.loc.gov/loc.mbrsmi/<collection>.<number>`, or its resource page `https://www.loc.gov/resource/mbrsmi.<collection>.<number>/`;
- the video file itself, from the page's **Download** menu (the MP4).

A page whose id starts with `mbrs` (most of the Library's films) needs no lookup. For any other page the server asks loc.gov once, but loc.gov often turns servers away with a bot check, so if it says it can't find the film, paste its permanent link or its MP4 link instead. The public-domain National Film Registry films are built in, so their pages always work, and their free-to-use page, `https://www.loc.gov/free-to-use/public-domain-films-from-the-national-film-registry/`, works as a list of 15 films (three of its 18, early films from 1896 to 1906, have no video file the server knows yet). Other free-to-use pages work as lists when loc.gov lets the server read them.

The films are big (hundreds of MB to a few GB, at 1080p), but they stream, so they start as quickly as any video.

#### ESO and ESA/Hubble videos

ESO (the European Southern Observatory) and ESA/Hubble publish their videos free to use with their credit, most under CC BY 4.0, including hundreds of fulldome planetarium shows and shorts. A video's page (`https://www.eso.org/public/videos/<id>/`, the same in ESO's other languages, or `https://esahubble.org/videos/<id>/`) plays from the site's own server: a fulldome video's dome preview (a 1024x1024 fisheye at about 10 Mbps, which fills a Dome screen on Fill), any other video's 1080p MP4 (or the next best MP4 it has). A link to one of those files (`https://cdn.eso.org/videos/...`) works too.

Archive pages work as lists: a category (`https://www.eso.org/public/videos/archive/category/fulldome/`, `https://esahubble.org/videos/archive/category/fulldome/`), a search, or a category's search (`.../archive/category/fulldome/?search=<words>`), up to 100 videos. The **ESO** and **ESO Fulldome** search sources search ESO's videos, up to 30 results, each with its credit as the channel. The server reads each video's page for its files and length, so a list's first load takes ten seconds or so; pages are kept for a day.

These only work with `untrusted-links="true"` in the snippet, as they can come from any site:

| Link | Example | Notes |
|---|---|---|
| Video or audio file | `https://.../movie.mp4` (also .webm, .mov, .m4v, .mp3, .m4a, .ogg) | Plays on the world's own video player, which takes the browser screen's place while it plays (see below). Stays in sync to within about a second. Audio files (.mp3, .m4a, .aac, .wav, .flac, .ogg, .opus) play in the browser screen instead, as Unity's player on Quest doesn't play audio on its own. |
| Image | `https://.../picture.jpg` (also .jpeg, .png, .gif, .webp, .avif, .bmp, .svg) | Shown in the browser screen, fitted to it, until someone skips. It has no length, sound or time, so there's nothing to sync, pause or turn down. Each viewer's device loads it from its site. |
| Google Drive file | `https://drive.google.com/file/d/<id>/view` | Shared with anyone who has the link. Played from Drive's download address, like a file. |
| Dropbox file | `https://www.dropbox.com/scl/fi/<id>/movie.mp4?rlkey=<key>&dl=0` | Its share link. Played like a file (the link is changed to give the file itself). |
| HLS stream | `https://.../index.m3u8` | Live streams play until someone skips; recorded ones stay in sync. The server must allow other sites to load it (CORS). |
| DASH stream | `https://.../manifest.mpd` | Like an HLS stream, played with dash.js. Protected (DRM) streams can't play, and some codecs (HEVC, MPEG-H audio) may not play in the client's browser. |
| VRCDN stream | `https://stream.vrcdn.live/live/NAME.live.ts` or `rtspt://stream.vrcdn.live/live/NAME` | Plays in the browser for everyone, PC and Quest. The PC `rtspt://` link is turned into the `.live.ts` one, since browsers and the world's video player can't play RTSP. Plays until someone skips. VRCDN's always-on test stream is `https://stream.vrcdn.live/live/vrcdn.live.ts`. |
| VDO.Ninja | `https://vdo.ninja/?view=<stream id>`, or `?room=<room>&scene` for a whole room | Shown as VDO.Ninja's own page and plays until someone skips. Volume and mute work; there's no pause or seek. Its video controls (picture-in-picture, fullscreen) are hidden, as fullscreen would blank the screen. Links that would join a room or send video (`?push=`, `?room=` without `scene`) aren't accepted. |
| Radio station | `https://.../station.pls`, `.xspf` or `.m3u`, or the stream's own address (`http://host:8000/stream`) | A station's playlist file, or its stream. See [Internet radio](#internet-radio). |
| Screen share (screen.sdq.st) | `https://screen.sdq.st:8443/?room=<room>`, or the room's publish link | The room's shared screen, played by the player itself, so volume, mute and pause work; there's no seek. It can be added before anyone is sharing: the screen says it's waiting and shows the share when it starts, and joins again if the connection drops. Needs `untrusted-links`. |

Without it, the server won't add them, and a player whose world doesn't allow them shows a notice instead of playing one. If a browser won't start a file with sound, it starts muted and the sound comes on at the first click on the screen.

**Files play on the world's video player.** Many file hosts (Hostforever, for one) won't let a web page on another site load their files, so in a world a file plays on the SDK's own video player (Unity's) instead of in the browser. While it plays, the video player takes the browser screen's place, and when the playlist moves on to something that needs the browser, the video player is removed and the browser comes back, so only one plays at a time. The browser waits as a small blank page, and is closed after 10 minutes without use. Volume, mute, `spatial`, skips, pause and the host's controls work as usual. Unity's player can't change speed, so instead of easing back into step it jumps when it is more than a second out. Which formats play depends on the device (MP4 with H.264 video is the safest, especially on Quest). On PC, Unity's player plays WebM only with VP8 video, so WebM named as VP9 or AV1 (as Wikimedia's copies are) and Wikimedia's own WebM play in the browser screen instead. Any file the world's player can't start (after 10 seconds for WebM, 20 for anything else) also moves to the browser screen for that viewer, which plays more formats if its host lets other sites play the file. In the browser a file is as sharp as the screen's resolution (up to 3840 wide), and a video that isn't 16:9 gets black bars there, so a 360 video in the browser has thin bars at its poles. Audio files play in the browser screen instead (Unity's player on Quest doesn't play audio without video, and can't play Ogg or Opus anywhere), so they need a host that lets other sites play its files. Ogg Theora video doesn't play on Quest at all. The video player is sized like the browser screen; set `native-screen-size` if it doesn't match yours. Outside a world, files still play in the browser.

**YouTube on the world's video player.** In a snippet, YouTube videos play on the world's video player too (set `youtube-native="false"` to keep them in the browser; on the old script tag it's off unless you set `youtube-native="true"`). It decodes on the headset's video hardware, so it plays far more smoothly on Quest than a browser, and it plays videos whose owners don't allow them to be embedded on other sites. Each viewer's own device looks the video up on YouTube (from a tiny hidden browser on youtube.com, closed after 10 minutes with nothing to look up), and the player's server turns that into a stream the video player can play; the video itself comes straight from YouTube, and the room still shares only the link and the time, so sync, seeking, pause and the host's controls work as usual. It starts in about 2 seconds. The quality follows the screen's resolution (the snippet's `resolution`, or the viewer's own from the panel): 1600 and up gives up to 1080p, 1100 to 1599 (such as 1280) up to 720p, 740 to 1099 up to 480p, and lower 360p or 240p. If the video keeps stalling for a viewer (a slow connection), it drops a quality for them (not below 360p) and starts again where everyone is (or, for a viewer who had skipped away from the others, where they were). A video that plays smoothly and then stops dead (YouTube cutting it off) moves to the browser screen at the same quality instead. YouTube ties a video's addresses to the IP address that looked it up: on a computer with both IPv4 and IPv6, the hidden browser may look it up over IPv6 while the video player fetches it over IPv4, and YouTube refuses that. The player's server notices when this happens, and the video moves to the browser screen within a few seconds rather than after 20. If the world's video player fails a YouTube video for a viewer (refused, cut off, kept stalling, not loading, not setting up, or still not playing after two jumps to where everyone is), that video plays in the browser screen for them, and stays there until the room's next video, which tries the world's video player first again. If the world's video player fails YouTube twice in a row for a viewer (a video that plays 10 seconds without a stall in between starts the count again, but being cut off, never starting or the client's player stopping for good counts twice in the whole visit even so), that viewer's YouTube videos play in the browser screen for the rest of the visit. The one exception to both is a video YouTube doesn't allow in the browser at all: the world's video player gets it back, once per video. When the client says why its video player stopped, the video moves to the browser screen at once, and the notice and the shared log give that reason. After a failure, a video that keeps stalling goes to the browser instead of stepping down through the qualities again, until one has played for 10 seconds without a stall. Rejoining the space or going to another world gives the world's video player another go. **Reload Screen** asks YouTube afresh and gives the world's video player another go. Live streams, `/shorts/` links and videos YouTube has only in a vertical format, age-restricted videos and anything else it can't play move to the browser screen (YouTube's own player) for that viewer, as do videos that haven't started within 20 seconds, counting the lookup. Its closed captions come with the lookup too (English by default when the video has them, captions made by people before YouTube's automatic ones, else its first track), and show at the bottom of the picture while the viewer has **CC** on. A viewer can pick another of the video's caption tracks in the panel's **Subtitles**, for themselves and that video. While the playlist is empty, the default video (`youtube`) plays on the world's video player too, from `start` for each viewer and not synced, as it does in the browser. It needs a client with the BS Browser.

**Karaoke backup for YouTube.** If the world's video player fails on a karaoke song and the embedded YouTube player also fails or stays stuck after a restart, that viewer's device checks KSync's storage, KSync's redirect and Karaoke Central in parallel. The checks send the YouTube video ID to those services and stop after 4.5 seconds or when a copy loads video metadata. Only that viewer switches to the MP4. The room keeps the YouTube link and playback time. Copies may differ in timing or quality. If none loads, normal YouTube retry and unavailable notices still apply. **Reload Screen** clears the local choice. This applies to queued karaoke tracks, excluding live streams, Shorts and previews.

Files, streams and Twitch videos show no length until the first player loads them; after that the playlist moves on when they end. A file whose length can't be found still plays, syncs, pauses and seeks, and shows how far in it is; it stays on its last frame at the end until someone skips to the next track. The Captions button works for YouTube, Vimeo, and HLS and DASH streams that have captions (English when there's a choice). For YouTube, English is the default track when the video has one, and a viewer can pick another of its caption tracks in the panel's **Subtitles**. Twitch and files on the world's video player have none to show. The "unavailable in your region" check only applies to YouTube. Pages that need a login can't be played. Dailymotion isn't supported, because its player now needs a player ID from a Dailymotion account.

### Source policy

This is the project's rule for which sites the player can have an adapter for (its own search, links or player).

- **What can be added:** a source is eligible if anyone can reach it publicly without credentials, and it has a stable public API or a player that can be embedded.
- **Where its content comes from:** whether it's licensed, ripped, uploaded by users or subject to DMCA notices is the responsibility of the source and the world's owner, not the player.
- **Who chooses:** the world's owner chooses which sources their world adds.
- **What's already here:** adapters already in the player are grandfathered. That includes YouTube's search and its lookup for the world's video player (`youtube-native`), with its retry after YouTube's bot check (`youtube-po-token`). They stay whether or not they meet the first point.

Decisions about new sources go by this policy.

### Switching mode in world

At the bottom of the panel's **⚙** (Settings) view, the **Space admins only** section has:

- **Switch to Karaoke** / **Switch to Playlist**, which switches the player for everyone in the space.
- **Use Snippet Default**, shown once the mode has been changed, which goes back to the snippet's `karaoke` setting.

Everyone sees these buttons, because the client can't always tell who is a space admin, but they only work for a space admin: the world's owner, an Owner or Moderator of the community hosting it, or a SideQuest admin. The choice is saved as protected space state (the key `fire-v-player-mode`), which the server refuses to let anyone else write, so a modified client can't change it either. When someone else presses one, nothing changes and the panel says so after a few seconds. Everyone in the space switches straight away, and people who join later start in the saved mode. With nothing saved, the player uses the snippet's setting.

- Space state lasts 24 hours after its last change, so after a day with no changes the player goes back to the snippet's mode.
- The shared playlist is kept while the room is in karaoke mode. Switching back to playlist mode brings it back and plays its current track from the start. Switching to karaoke stops what's playing.

### Admin Take Over

The **Space admins only** section also has **Admin Take Over** (shown when you aren't the host). It makes a space admin the host even when the player is locked or the host has turned Take Over off, so a world's owner or moderators can always stop someone running the player.

- While the admin is in the space, nobody else can take over (Take Over is turned off for them). They can change who controls the player (see [Who controls the player](#who-controls-the-player)) like any host.
- When they leave the space, the usual rule applies: 42 seconds later anyone can take over again. So people can still use the player when no admin is around.
- It works the same way as the mode switch: pressing it saves the admin's ID as protected space state (the key `fire-v-player-admin`), which only space admins can write. When that change arrives, the admin's own player asks the server for control. For anyone else the write is refused, and after a few seconds the panel says "Only space admins can take control this way."
- The player server can't check who is a space admin itself. It trusts the admin's player, as it trusts every player's own user ID. That stops anyone using the normal client, but not a modified one.
- A private instance's creator is a space admin inside it, but not in the world's public instance, so a private instance has a room of its own (see [Rooms](#rooms)): its creator's Admin Take Over only takes control of that one. The player waits for the app to say which instance it's in before it joins a room. If the app never says (after 15 seconds), the player uses the world's room and Admin Take Over is off until the space is joined again. An app without private instances (one without `scene.GetRoomInfo`, which the SDK added with them) keeps the world's room as before.
- A room shared on purpose with `shared:` (see [Rooms](#rooms)) is shared by every world that uses it, so an admin of one of them can take control of it for all of them. Otherwise each space has its own room.

### Rooms

Everyone in the same room sees the same player and playlist. The room comes from the space and its room code (`room` on the snippet, `instance` on the script tag):

- **No code:** the space's URL, so each space has its own room.
- **A code** (`room="movies"`): the space's URL and the code, so two spaces that happen to pick the same code don't share a playlist. One space can still have several rooms with different codes.
- **`shared:` and a code** (`room="shared:gothparty"`): the same room in every world that uses that code, for linking worlds on purpose.
- **A private instance** (**Settings > General > Create Private Instance**, or a world's own script): the app gives every instance of a world the same URL (it takes the query, such as `?instance=1`, off a space's address), so the player asks the app which instance it's in and adds the private instance's key to the room: `<room> private:<key>`. Each private instance has its own playlist, starting from the snippet's `playlist`, and nothing done in it reaches the world's own room. An event's instance gets one too (`<room> event:<id>`). A `shared:` room is split the same way. Each viewer's [saved lists](#saved-lists) are the same in every instance of the world.
- **Unity play mode:** every creator's play mode has the same address (`http://localhost:...`), so the snippet's own id is added too and each project gets its own play-mode room. (Script tags have no such id, so in play mode they still share by URL and code.)

Before this, a code alone was the room, shared by every world that used it. When a space opens its new room and the server has nothing saved for that room yet, it copies the playlist, lists and settings saved under the old code into it, once. After that the two rooms are separate: changes to the old room don't reach the new one. The old room is left as it was, so a world that still uses it (or `shared:` with the same code) keeps it. The lists each viewer saved on their own device come along the same way: the ones saved under the old code are used only while none are saved for the new room.

In Unity play mode a snippet doesn't copy anything: its old rooms were the ones every creator shared, so its play-mode room (which has the snippet's id) starts empty. A script tag has no such id, so in play mode it still copies its old room for a code that isn't `shared:`.

### How long a room remembers its playlist

The server keeps each room's playlist, lists and settings, so whoever comes next finds the playlist as it was left. It keeps them for a week after the room last changed, then forgets them, and the next visitor gets the snippet's `playlist` again.

For a world where drop-in visitors change the playlist, a week can be too long. `playlist-reset-after` makes the room go back to the snippet's own playlist once nobody has been in it for that long: `playlist-reset-after="24"` after a day. It's in hours (`1.5` is an hour and a half), or a number with `m`, `h` or `d` after it: `90m`, `12h`, `1d`. The time counts from when the last person left, so a room that's in use isn't reset however long it's been since anyone changed the playlist.

- The room then starts as a new one: the snippet's playlist and mode, nobody waiting, and the first person to arrive is the host. The room's [saved lists](#saved-lists) stay, as they were saved on purpose.
- It can only make the time shorter. Longer than a week, or empty, keeps the room for the server's week. It can't be shorter than 6 minutes: a room stays loaded for 3 minutes after the last person leaves, and the reset is made when someone next arrives.
- Each world's snippet sets it for its own room. In a `shared:` room the last world to have someone join sets it.
- The room keeps the setting it was last given, and that saved setting decides whether the room resets as someone arrives. So a new or changed `playlist-reset-after` counts from the visit after the one that brings it.

### Blacklist

The owner of the server can stop someone using the player in every world (see [DEPLOYMENT.md](DEPLOYMENT.md#blacklist)). A blacklisted person still sees and hears the video, but every button, the panel and the hand controls do nothing, clicking on the screen does nothing, and their volume stays at 100%. They aren't told why: the player just looks frozen to them. They're matched by their Banter user ID, not their name, so someone else with the same name isn't affected.

---

## 3D Screen

`screen-3d="true"` in the snippet (a checkbox in Unity) adds a second, bigger screen that shows what the player is playing: flat, curved, a half dome, a dome or all round, in 2D or 3D. In VR each eye sees its own picture of a side by side or over-under video. It's off unless you turn it on, and nothing is downloaded for it while it's off. The player's own screen stays as it is.

Everyone gets a small panel beside it to turn it off or pick another shape, 3D format, size or fix for themselves. Space admins also have **Everyone** on that panel, which is kept for the space.

| Setting | Default | What it does |
| :--- | :--- | :--- |
| `screen-3d` | `false` | `true` adds the screen. |
| `screen-3d-position` | `0 0 0` | The spot on the floor people watch it from, in Unity world values. Flat and curved screens stand 5 m in front of it, and domes (6 m from the middle to the edge) go round it. |
| `screen-3d-rotation` | `0 180 0` | Which way people look from there, in degrees. At `0 0 0` the screen is towards +Z. The default puts it behind somebody facing the player's own screen. |
| `screen-3d-shape` | `flat` | `flat`, `curved`, `half dome`, `dome` or `360`. A dome or 360 also surrounds anything else inside it, such as the player's own screen. |
| `screen-3d-width` | `6` | Metres, 3 to 12, for the flat and curved screens. |
| `screen-3d-video` | `off` | How the 3D video is packed: `off` (2D), `side by side` or `over-under`. |
| `screen-3d-panel` | `true` | `false` leaves the panel out: everyone keeps the settings here. |

These work too, added by hand in `index.html`:

| Setting | Default | What it does |
| :--- | :--- | :--- |
| `screen-3d-picture` | empty | For the domes and 360: `big screen`, `fisheye`, `180` or `360`. Empty picks what suits the shape. |
| `screen-3d-swap-eyes` | `false` | `true` if near things look far away. |
| `screen-3d-trim-bars` | `false` | `true` if a 3D video comes with black bars and looks stretched. |
| `screen-3d-panel-position` | empty | Where the panel is in the world. Empty puts it to the left of the watching spot. |
| `screen-3d-panel-scale` | `1` | The size of the panel. |

They're world values whatever `controls-follow-screen` is. The [live preview](#in-unity) outlines the screen and gives the watching spot a drag handle while `screen-3d` is on. The screen only comes with the snippet, not with the old script tag.

The screen is a Unity file, `3d-screen.bee`, in this repository's GitHub releases, under the tag `3DScreenAsset01`. To update it, upload the new one there under the same name, add one to `VERSION` in `src/screen-3d/index.ts` and run `npm run build`: the app keeps files by address, so without that people go on seeing the old one.

## Parameter Reference

All parameters are optional unless marked as **(Required)**.

### Core Parameters

| Attribute | Description | Default Value |
| :--- | :--- | :--- |
| `src` | **(Required)** The URL to your running Fire-V-Player instance's `playlist.js` or `karaoke.js` file. | N/A |
| `instance` | The room code (`room` on the snippet). Each space has its own room for a code; `shared:<code>` is the same room in every world that uses it. See [Rooms](#rooms). | Empty: the space's URL |
| `playlist` | The playlist to load by default if the instance is empty (not in karaoke mode, where empty means nobody is singing): a YouTube playlist ID (e.g., `PL...`) or link, or a link to a list of links (a `.txt` or `.m3u` file, a Google Doc, a Drive folder or an archive.org item; see [Playlists of links](#playlists-of-links)), a Tubi category or series, or a NASA+ series (see [Links from other sites](#links-from-other-sites)). | `""` |
| `playlists` | Saved playlists for the Lists tab: comma separated YouTube playlists (IDs or links), links to lists of links, Tubi categories and series, NASA+ series, ESO and ESA/Hubble archive pages, and single video or stream links, up to 10 with `playlist`. See [Saved lists](#saved-lists). | `""` |
| `youtube` | The URL of a single YouTube video to use as the default "silent" video when nothing is playing. | A silent visual video |
| `volume` | The initial volume, from `0` to `100`. | `40` |
| `mute` | Whether the player should start muted. | `false` |
| `untrusted-links` | Whether links from any site (video files, `.m3u8` and `.mpd` streams, VRCDN, VDO.Ninja, screen.sdq.st screen shares, radio stations' playlists and streams) can be played, as well as YouTube, Twitch, Vimeo, Tubi, NASA+, the Internet Archive, the Library of Congress, ESO and the other sites in [Links from other sites](#links-from-other-sites) that always work. Off by default, as those links aren't moderated. Each viewer's own world must allow them for them to play on their screen. Turns on `mature-links` too, as a file from any site has no rating to check. See [Links from other sites](#links-from-other-sites). | `false` |
| `mature-links` | Whether titles for adults from Tubi (rated R or TV-MA, or not rated) and the Internet Archive (its adult films), Bilibili's videos (which have no ratings), and PeerTube videos and Owncast streams marked as sensitive, can be found, added and played. Off by default, as none of these sites asks for a viewer's age. Each viewer's own world must allow them for them to play on their screen. `untrusted-links` turns this on too (a file from any site has no rating to check), but this can be on without it. See [Titles for adults](#titles-for-adults). | `false` |
| `ready-delay` | The longest, in seconds, a new song waits for everyone's screen to load it before it starts. It starts 2 seconds after every screen has loaded it, so a room of PCs hardly waits, and a slow screen (a Quest) no longer starts the song late and then jumps ahead to catch up. On the world's video player, a screen counts as loaded once it has had the song ready for a moment (longer on a Quest); it plays muted until the start, going back to the beginning just before it, so it starts smoothly from the beginning with its sound. A screen that takes longer than this catches up as before. In karaoke the song says Get ready while it waits, then counts down 3, 2, 1 once everyone has it (or once the wait is over), so a karaoke song waits at most this plus 3 seconds. `0` starts playlist songs at once and gives karaoke its plain 3-second countdown. Up to `15`. Live videos start at their live point, so they don't wait. | `8` |
| `playlist-reset-after` | How long, once nobody is in the room, changes made in the world to the playlist last before it goes back to `playlist`: hours (`24`), or a number with `m`, `h` or `d` after it (`90m`, `1d`). At least 6 minutes; empty, or more than a week, keeps them for the server's week. See [How long a room remembers its playlist](#how-long-a-room-remembers-its-playlist). | `""` (a week) |
| `captions` | Whether closed captions start on. Each viewer can turn them on or off in the panel's Settings for their visit; rejoining starts with this setting again. | `true` |
| `resolution` | The width in pixels of the screen's page, which is 16:9 (`1600` is 1600 x 900). Higher is sharper, and YouTube and Twitch lay out as for a bigger window, but each frame costs more to draw, especially on Quest. The screen stays the same size in the world whatever the resolution. Each viewer can pick another for their own screen in the panel's More view. From 640 to 3840. HLS and DASH streams play in the quality that fits it. | `1280` (`1600` on the old script tag) |
| `space-screen` | Altspace (SideQuest Creator SDK) only. `auto`: the screen draws the space page's own browser, with the player page laid over that page, so no second browser is opened. It's used when the client can resize the space page (its `SetWorldBrowserSize` call or the `!swbs!` command) and the page really takes the size within 5 seconds; otherwise, and for a second player in the same space (only one can have the space page), the screen is a browser as before. The space page goes back to its own size when the player is removed. This screen can't be clicked, so Twitch links, which need clicks to start playing, always get a browser screen instead. When a YouTube video doesn't start on it, which is how YouTube's "confirm you're not a bot" check shows, YouTube gets a browser screen that can be clicked for the rest of that viewer's visit. `false`: always open a browser for the screen. Banter is unaffected. | `auto` |
| `native-screen-size` | The size (`"width height"`, before `scale`) of the world video player that video files (and YouTube, see `youtube-native`) play on. Empty matches the browser screen. | `""` (1 x 0.5625) |
| `youtube-native` | Whether YouTube videos play on the world's video player instead of the browser screen. See [YouTube on the world's video player](#links-from-other-sites). | `true` in a snippet, `false` on the script tag |
| `youtube-po-token` | When YouTube answers a viewer's lookup with "Sign in to confirm you're not a bot", whether their lookup tries once more with a token from YouTube's own bot check (BotGuard), run in the hidden lookup browser. It stops trying for the visit the first time it fails or doesn't help, and never makes the lookup wait more than about 4 seconds. `"false"` turns it off. | `true` |
| `youtube-block-test` | For finding out why YouTube blocks a viewer. `"true"`: the first time in a visit that YouTube answers a viewer's lookup with "Sign in to confirm you're not a bot", the player asks YouTube for the video in three ways, from the hidden lookup browser and from a second one with another user agent, and writes the answers in the log ("Block test" lines, which Share Log sends). It fixes nothing by itself, and it's about eight more requests from a connection YouTube already distrusts, so turn it on only while you need it. | `false` |
| `screen-debug` | Set to `true` to show, in a corner of the screen, the page's size, zoom and pixel ratio as the screen's browser reports them. For checking how the page fits the screen on a headset. | `false` |

### 3D Environment Parameters

| Attribute | Description | Default Value |
| :--- | :--- | :--- |
| `position` | The `x y z` position of the player screen in the 3D scene. | `0 0 0` |
| `rotation` | The `x y z` rotation of the player screen. | `0 0 0` |
| `scale` | The `x y z` scale of the player screen. | `1 1 1` |
| `spatial` | Set to `true` to make the volume fade as you move away from the screen. Turned off, the volume is the same wherever you stand. It works with both `audio-3d` settings. Each viewer can pick their own with the panel's **◔ Fade** button (in ☰), which their device remembers. | `true` |
| `spatial-min-distance` | The distance at which the sound starts to fade (with `spatial` on). | `5` |
| `spatial-max-distance` | How far past `spatial-min-distance` the sound reaches zero. | `40` |
| `spatial-toasts` | Whether the screen shows the volume (`(spatial) vol: 45%`) as it fades with distance. `false` hides those notices. The volume buttons still show theirs. | `true` |
| `audio-3d` | `true`: 3D sound from the direction of the screen (or the audio positions). `false`: 2D sound, the same in both ears. See [2D and 3D sound](#2d-and-3d-sound). Each viewer can pick their own with the panel's **♫ Sound** button (in ☰), which their device remembers. | `true` |
| `audio-position` | The `x y z` position the sound comes from, in the same terms as `position`. Empty: the screen. | *(empty)* |
| `audio-position-left`, `audio-position-right` | Separate `x y z` positions for the left and right speakers of anything on the world's video player (**video files**, and **YouTube** while it plays there), for stereo across a room. Links in the browser play through one speaker, which uses `audio-position`. | *(empty)* |
| `mip-maps` | The number of mip-map levels for the browser texture, in older Banter clients. The Creator SDK ignores it. | `1` |

#### 2D and 3D sound

| `audio-3d` | What you hear |
|---|---|
| `true` | 3D sound from the direction of the screen (or the audio positions). |
| `false` | 2D sound, the same in both ears. |

Whether the sound gets quieter with distance is the separate `spatial` setting, which works with both: full volume within `spatial-min-distance`, silent `spatial-max-distance` further on.

To fade the sound from your world's own script instead, such as when players leave a room, see [Volume scale](#volume-scale).

`audio-3d` and the audio positions set the Unity Audio Sources the sound plays through, on PC and on Quest:

- **Video files, and YouTube videos on the world's video player** (`youtube-native`), play through that player, which has a speaker for each channel: `audio-3d`, `spatial`, `audio-position` and the left and right positions all apply.
- **Links in the browser** (YouTube whenever it plays in the browser instead: live streams, `/shorts/` links and vertical-only videos, age-restricted videos, `youtube-native="false"`, or a video that didn't start in time; and Twitch and every other link) play through the screen browser's speakers. The space-page screen (`space-screen`) has no speakers a page can set, so while `audio-3d` is `false` (2D), or an audio position is set, the screen is a browser of its own instead.

> **Left and right are for the world's video player only.** `audio-position-left` and `audio-position-right` place the two sides of a stereo **video file**, or a **YouTube video playing there**, which have a speaker each. A browser (YouTube in the browser, Twitch and every other link) plays both sides through **one** speaker that neither a page nor a kit can split or copy in the app as it is (its content check refuses graphs that touch the browser's sound emitter). That speaker goes to `audio-position`, or stays at the screen. With `audio-3d` on it fades with distance from there when `spatial` is on, and doesn't fade when `spatial` is off.

> **This needs an app with the SDK's typed API (`BS.Unity`).** The page sets the speakers through it. In an app without it, `audio-3d="false"` (2D) and the audio positions do nothing (`spatial` still fades the volume), and the player says so in the console and when a viewer picks a sound in the panel.

### UI & Control Parameters

| Attribute | Description | Default Value |
| :--- | :--- | :--- |
| `hand-controls` | Set to `true` to give each player seven buttons: mute, volume down and up, reload (your screen only), skip back and forward (your player only), and the Playlist / Singers panel, which opens in front of you, with a volume bar under them. They start on the back of the left wrist in VR and at the bottom right of the view on desktop, and each player can move them (see [Hand controls](#hand-controls)). They come back if you leave and rejoin the space. | `false` |
| `hand-controls-place` | Where the hand buttons start, until a player picks somewhere else: `auto` (left wrist in VR, big view corner on desktop), `left`, `right`, `view`, `big-corner`, `corner`, `front` or `off`. The wrists are only for VR and the corners only for desktop: a player who can't see the place starts at their own default. | `auto` |
| `hand-controls-position` | Moves the hand buttons on the wrist: `x y z` in metres, in the left hand's own Unity axes (mirrored on the right hand) (not converted, in a snippet or a script tag). Empty uses the built-in layout. `z` slides them along the hand, away from the wrist toward the fingers (bigger) or toward the wrist (smaller); `x` lifts them off the back of the hand (more negative). | `0 0.046 0.07` |
| `hand-controls-playlist` | `false` leaves the Playlist (Singers) button off the hand controls, with a gap where it was. To open the panel from your own button instead, see [Opening the Playlist Panel](#opening-the-playlist-panel). | `true` |
| `hand-controls-rotation` | Turns the hand buttons on the wrist: `x y z` in degrees, in the left hand's own Unity axes (mirrored on the right hand). For example add `180` to `y` if they face into the wrist, add `180` to `z` if they're upside down, or change `z` by `90` to turn them on the wrist. | `0 90 180` |
| `button-position` | The `x y z` position of the in-world UI buttons, relative to the player screen. | `0 0 0` |
| `button-rotation` | The `x y z` rotation of the in-world UI buttons. `0 0 0` (or empty) means "the same as the screen's rotation", not zero, so for a true zero on a turned screen use something like `0.001 0 0`. | `0 0 0` |
| `button-scale` | The `x y z` scale of the in-world UI buttons. | `1 1 1` |
| `button-playlist` | `false` leaves the Playlist (Singers) button out of the first row under the screen, with a gap where it was, so a space's owner can choose where people reach the playlist (for example only from a row by the stage) without locking it to admins. You can also open the panel from your own button anywhere in the world with [FireVPlayer.openPlaylist()](#opening-the-playlist-panel). | `true` |
| `button-2-position`, `button-2-rotation`, `button-2-scale` (and `button-3-...`, and so on) | Another copy of the row of buttons, placed like the first with these three; each number makes one more row, while the numbers run on without a gap. Every row does the same as the first, except that `button-2-playlist="false"` (and so on) leaves the Playlist (Singers) button out of that row, like `button-playlist` for the first. An empty or `0 0 0` position means no row (and none after it). See [More rows of buttons](#sidequest--altspace-creator-sdk-snippet). | *(none)* |
| `playlist-panel-2-position`, `playlist-panel-2-rotation` (and `playlist-panel-3-...`, and so on) | Where row 2's Playlist (Singers) button opens the in-world panel: its middle, in the same units as `position`, and a world rotation (empty or `0 0 0`: the row's). Empty or `0 0 0` position: where the first row's button opens it. | *(none)* |
| `reload-button` | Adds a Reload button to the row under the screen, after Playlist, which reloads only that player's screen (see [Reloading your screen](#reloading-your-screen)). `false` leaves it out. | `true` |
| `play-pause-button` | Adds a Play/Pause button to the row under the screen, before the skip buttons. Only the host sees it, and it shows Pause while playing and Play while paused. While the host has paused, everyone stays paused: a viewer's own skip moves their screen but doesn't start it, and when the host plays again everyone goes to the same point. `false` leaves it out. With both this and `reload-button` off, the row is laid out as before they existed. | `true` |
| `playlist-ui` | Kept for backwards compatibility. The 2D playlist page has been removed, so the Playlist (or, in karaoke mode, Singers) button always opens the in-world UI Toolkit panel whenever the client has the UI Kit, even when a world's settings still say `playlist-ui="page"`. | `auto` |
| `playlist-panel-position` | Where the in-world panel sits in the world, in the same units as `position`. When set, `playlist-panel-rotation` is a world rotation too (empty = the screen's rotation), and `playlist-panel-offset` is ignored. | (beside the screen) |
| `playlist-panel-offset` | Where the in-world panel sits, relative to the screen, in metres: `x` right, `y` up, `z` toward the viewer. Empty puts it just right of the screen. | (beside the screen) |
| `playlist-panel-rotation` | The in-world panel's rotation: relative to the screen, or a world rotation when `playlist-panel-position` is set. Empty: relative `0 -20 0` (turned slightly toward the screen's centre), or the screen's rotation. | (see description) |
| `playlist-panel-scale` | Size of the in-world panel. `1` is about 1.5 m wide. | `1` |
| `playlist-panel-front-height` | When the hand's Playlist button opens the panel in front of you, how high above the floor you stand on its middle goes, in metres. | `1.4` |
| `data-playlist-icon-url` | URL for a custom "Playlist/Singers" button icon. | Default icon |
| `data-vol-up-icon-url` | URL for a custom "Volume Up" button icon. | Default icon |
| `data-vol-down-icon-url` | URL for a custom "Volume Down" button icon. | Default icon |
| `data-mute-icon-url` | URL for a custom "Mute" button icon. | Default icon |
| `data-unmute-icon-url` | URL for a custom "Unmute" button icon, which the Mute button shows while you're muted. | Default icon |
| `data-play-icon-url` | URL for a custom "Play" icon (the host's Play/Pause button while paused). | Default icon |
| `data-pause-icon-url` | URL for a custom "Pause" icon (the host's Play/Pause button while playing). | Default icon |
| `data-reload-icon-url` | URL for a custom "Reload" button icon. | Default icon |
| `data-skip-forward-icon-url` | URL for a custom "Skip Forward" button icon. | Default icon |
| `data-skip-backward-icon-url` | URL for a custom "Skip Backward" button icon. | Default icon |
| `data-controls-show-icon-url` | URL for a custom icon on the hand controls' show button (while they're folded away). `https://firer.at/files/fvp/ControlsShow.png` is the earlier dotted one. | Default icon |
| `data-controls-hide-icon-url` | URL for a custom icon on the hand controls' hide button. `https://firer.at/files/fvp/ControlsHide.png` is the earlier dotted one. | Default icon |

The default icons are Material icons on a round disc, in the UI Kit's colours. The earlier dotted icons are still hosted, so a snippet can switch back to them with these attributes: `https://firer.at/files/fvp/` followed by `Playlist.png`, `VolUp.png`, `VolDown.png`, `Mute.png`, `Unmute.png`, `Play.png`, `Pause.png`, `Reload.png`, `Forward.png` (skip forward), `Backwards.png` (skip backward), `ControlsShow.png` or `ControlsHide.png` (the hand controls' show and hide button).

### Karaoke Mode Parameters

| Attribute | Description | Default Value |
| :--- | :--- | :--- |
| `singer-button-position` | The `x y z` position of the "Join/Leave Queue" button. | `0 ${-yScale*0.335} 3` |
| `singer-button-rotation` | The `x y z` rotation of the "Join/Leave Queue" button. | `-30 180 0` |
| `singer-panel-position`, `singer-panel-rotation` | Where the Singers button opens the in-world panel: its middle, in the same units as `position`, and a world rotation (empty or `0 0 0`: the screen's). Empty or `0 0 0` position: just above the button. | *(none)* |
| `box-trigger-enter-enabled` | Set to `true` to automatically start the next singer's song when they enter a trigger volume. | `false` |
| `box-trigger-exit-enabled` | Set to `true` to automatically stop the song and remove the singer when they leave a trigger volume (5 seconds after the last of their body, head and hands is out). | `false` |
| `box-trigger-position` | The `x y z` position of the trigger volume, relative to the in-world buttons. | `0 0 0` |
| `box-trigger-rotation` | The `x y z` rotation of the trigger volume. | `0 0 0` |
| `box-trigger-scale` | The `x y z` size of the trigger volume, in metres (it's a 1 m box before scaling). | `1 1 1` |
| `karaoke-search-options` | The quick options under the panel's search in karaoke mode, comma separated, in the order they show. Each adds its words to the search, except `silence`, which searches for a silent track. For example `karaoke, lyrics, silence`, or `karaoke, instrumental, backing track`. Empty or unset shows the default list; `none` shows none. | `karaoke, lyrics, zoom karaoke, edkara, silence` |

### Miscellaneous Parameters

| Attribute | Description | Default Value |
| :--- | :--- | :--- |
| `announce` | Set to `true` to enable voice announcements for users joining. | `true` |
| `announce-four-twenty` | Set to `true` to enable a special 4:20 announcement. | `false` |
| `one-for-each-instance` | Set to `true` to create a unique player instance for each unique user, even with the same `instance` ID. | `false` |

---

## Programmatic Control

You can control the player from your own scripts or Unity Visual Scripting graphs using `window.FireVPlayer` and, once initialized, `window.videoPlayerCore`.

### Opening the Playlist Panel

`FireVPlayer.openPlaylist()` opens the in-world playlist panel (or the **Singers** panel in karaoke mode) in front of the player who triggered it — the same way the hand controls' Playlist button does:

- Only that player's panel opens or moves.
- If they have turned away while it is open in front of them, pressing it again brings the panel round to face them; pressing it again while it is still in front of them closes it.
- It works on desktop and in VR, from anywhere in the world, even when `hand-controls`, the buttons under the screen, and `button-playlist` are all turned off.
- It is safe to call at any time, never throws, and returns nothing (no Promise, so it works cleanly with Visual Scripting's **Inject BullSchript**). If pressed before the player finishes starting, the latest press opens the panel as soon as it is ready (within about 15 seconds; older presses are dropped). For a blacklisted viewer, it does nothing.

#### JavaScript button

Any clickable object needs a collider on the **UI** layer (`BS.L.UI`, or **Menu**): clicks only reach colliders on **UI** or **Menu**.

```javascript
myObject.On('click', () => FireVPlayer.openPlaylist());
```

#### Unity Visual Scripting button (no JavaScript needed)

You can wire a button in Unity without writing any JavaScript of your own:

1. Create your button object (for example a Cube or Quad) and make sure it has a **Collider** (such as a Box Collider).
2. In the Inspector's top-right **Layer** dropdown, set the object's layer to **UI** (or **Menu**). Clicks only reach colliders on **UI** or **Menu** (both in the app and in Play mode).
3. Add a **Script Machine** component (**Add Component > Visual Scripting > Script Machine**), leave **Source** on **Embed**, and click **Edit Graph**.
4. Right-click in the graph to add **On Click** (under `Events > BS > PlayerEvents`), and add **Inject BullSchript** (under `BS > Browser`; the node is labelled **Inject BS**).
5. Wire the arrow from **On Click** into **Inject BS**, type `FireVPlayer.openPlaylist()` into its **BullSchript** field, and leave **Return ID** empty.

**To put the button on a player's hand:** add a **BS Attached Object** component to the button (or to a parent object holding it), leave **Avatar Attachment Type** on **AttachToAvatar**, set **Avatar Attachment Point** to a hand bone such as `LEFTARM_HAND` or `RIGHTARM_HAND`, adjust **Attachment Position** and **Attachment Rotation** to place it on the hand, tick **Auto Attach**, and leave **Auto Sync** off so only that player sees their own button.

### Volume Control

- **Set Absolute Volume:**

```javascript
// Sets the volume to 50%
window.videoPlayerCore.setAbsoluteVolume(50);
```

- **Adjust Volume by Increment:**

```javascript
// Increases volume by 10%
window.videoPlayerCore.setVolumeIncrement(10);

// Decreases volume by 15%
window.videoPlayerCore.setVolumeIncrement(-15);
```

#### Volume scale

`setVolumeScale(scale)` multiplies the volume the local player hears by `scale`, from `0` (silent) to `1` (unchanged). Use it to fade the music out when someone leaves an area:

```javascript
let scale = 1;
function applyScale() {
  // The player can take a moment to start after your script does.
  if (window.videoPlayerCore) window.videoPlayerCore.setVolumeScale(scale);
  else setTimeout(applyScale, 500);
}
function setAreaVolume(value) {
  scale = value;
  applyScale();
}

setAreaVolume(0);   // left the club
setAreaVolume(0.5); // on the stairs
setAreaVolume(1);   // inside
```

- It works together with the viewer's own volume and the distance fade (`spatial`), and doesn't change their volume setting.
- It applies to every player on the page, including ones made later, until the page reloads.
- It shows no volume notice on the screen, and it's safe to call every frame.
- It doesn't quieten the player for someone on the server's [blacklist](#blacklist): their volume stays at 100%.
- Bilibili's videos, when they play in a frame inside the player page, can't be turned down, only muted: they stay at full volume until the volume reaches `0`. Twitch clips can't be turned down or muted.
- Don't replace `heardVolume()` or call `sendVolume()` yourself. Remove any such override first.
