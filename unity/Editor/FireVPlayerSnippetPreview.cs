// Live scene preview for the Fire-V-Player snippet (Banter Creator SDK).
//
// The SDK's <bs-gizmo> outlines only follow a setting's position: their size and rotation are
// fixed in the snippet. This draws where the player will really put the screen, the buttons, the
// playlist panel and karaoke's Singers button (in orange), and redraws as soon as any setting
// changes, scale and rotation included. It follows the same rules as snippet.js and core.js,
// controls-follow-screen too.
//
// Put this file in a folder named Editor in a Unity project that has the Creator SDK
// (e.g. Assets/Editor/). Anywhere else it doesn't compile (it uses editor-only code), and the
// Console shows errors instead. It draws while the snippet's GameObject is selected, and with
// karaoke on gives the Singers button a drag handle (the SDK has none for it). Extra rows of
// buttons (button-2-position, button-3-..., see core.js parseParams) get an outline and a drag
// handle each too, and so does the 3D screen while screen-3d is on.
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Xml.Linq;
using BS;
using BS.SDKEditor;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace FireVPlayer.EditorTools
{
    /// <summary>
    /// Editor tool providing live Scene view preview for Fire-V-Player snippets.
    /// Draws the screen, buttons, playlist panel, and karaoke Singers button
    /// reflecting Inspector changes in real time.
    /// </summary>
    [InitializeOnLoad]
    static class FireVPlayerSnippetPreview
    {
        const string SnippetName = "fire-v-player";

        // Sizes from the player (core.js / playlist-panel.js).
        const float ScreenAspect = 9f / 16f;      // the screen is 1 m wide at scale 1
        const float ButtonsDrop = 0.335f;         // buttons sit this far under the screen's middle, times its Y scale
        const float PanelWidth = 1.4f;            // playlist panel, times playlist-panel-scale
        const float PanelAspect = 940f / 1100f;
        static readonly float[] OriginalButtonX = { -0.633f, -0.332f, -0.081f, 0.23f, 0.471f, 0.693f };
        const float IconSize = 0.2f;
        static readonly Vector2 SingerSize = new Vector2(1f, 0.3f);
        static readonly Vector3 SingerTilt = new Vector3(30, -180, 0);

        // The 3D screen (src/screen-3d/): metres from the watching spot to the flat screen, up to it, and a dome's radius.
        const float Screen3DDistance = 5f, Screen3DBottom = 0.6f, Screen3DEyes = 1.5f, Screen3DDome = 6f;

        static readonly Color Outline = new Color(1f, 0.55f, 0.1f, 0.95f);
        static readonly Color Fill = new Color(1f, 0.55f, 0.1f, 0.25f);
        static readonly Color SingerOutline = new Color(1f, 0.3f, 0.7f, 0.95f);
        static readonly Color SingerFill = new Color(1f, 0.3f, 0.7f, 0.25f);
        // The part of a fill hidden behind other meshes is drawn this faint (its outline is dotted).
        const float HiddenAlpha = 0.3f;

        // The gap to a wall behind the screen or panel (see WallGap).
        const float WallLookAhead = 1f;     // how far behind it to look for a wall
        const float WallLookBack = 0.1f;    // and how far in front, for one it's gone through
        const float WallDeepLookBack = 2f;  // how far in front to look for the face of a wall it's inside
        const float SuggestedGap = 0.01f;   // closer than this, the wall may flicker through it
        static readonly Color GapGood = new Color(0.35f, 0.9f, 0.45f, 1f);
        static readonly Color GapWarn = new Color(1f, 0.25f, 0.2f, 1f);
        static readonly Color GapNone = new Color(0.8f, 0.8f, 0.8f, 0.8f);

        /// <summary>
        /// Subscribes to snippet synchronization changes to trigger SceneView repaints.
        /// </summary>
        static FireVPlayerSnippetPreview()
        {
            // Inspector edits and gizmo drags all go through SnippetHtmlSync, so redraw on each.
            SnippetHtmlSync.Changed += (kind, instanceId, attribute) => SceneView.RepaintAll();
            SceneView.duringSceneGui += OnSceneGui;
        }

        /// <summary>
        /// Draws the outlines for a selected snippet. It's called from the Scene view's own drawing
        /// (OnSceneGui), not as a gizmo, so it shows even with the Scene view's Gizmos turned off.
        /// </summary>
        /// <param name="snippet">Snippet component instance.</param>
        static void Draw(BSSnippet snippet)
        {
            if (snippet == null || string.IsNullOrEmpty(snippet.InstanceId)) return;
            XElement e;
            try { e = SnippetHtmlSync.Get(snippet.InstanceId); }
            catch (Exception) { return; }
            // altvr.app accepts the slug in any case, and the SDK names the element after what was
            // typed (e.g. "Fire-V-Player"), so the name is matched the same way.
            if (e == null || !IsFireVPlayer(e)) return;
            bool used = WarnAboutCopies(e);

            // The player never sees the snippet's GameObject (or its parents): every value is
            // measured from the world's origin. So this draws from the origin, where the player
            // will really be. The SDK's own blue gizmos are drawn from the object instead, so
            // they're off by the object's position and rotation when it isn't at the origin.
            var t = snippet.transform;
            var frame = Matrix4x4.identity;
            WarnIfMoved(t);

            bool follow = Attr(e, "controls-follow-screen") == "true";
            bool karaoke = Attr(e, "karaoke").ToLowerInvariant() == "true" || Attr(e, "mode").ToLowerInvariant() == "karaoke";

            // Screen
            var sPos = Vec(e, "position") ?? Vector3.zero;
            var sRot = Quaternion.Euler(Vec(e, "rotation") ?? Vector3.zero);
            var sScale = Vec(e, "scale") ?? Vector3.one;
            Rect(frame, sPos, sRot, Vector3.one, new Vector2(sScale.x, sScale.y * ScreenAspect), Outline, Fill,
                used ? "Screen" : "Screen (NOT USED: another Fire-V-Player comes first in index.html)");
            WallGap(frame, sPos, sRot, new Vector2(sScale.x, sScale.y * ScreenAspect));

            // Buttons: "0 0 0" (or empty) puts them under the screen, turned with it.
            var under = sPos + new Vector3(0, -sScale.y * ButtonsDrop, 0);
            var bp = SetVec(e, "button-position");
            var br = SetVec(e, "button-rotation");
            var bPos = bp.HasValue ? (follow ? sPos + sRot * bp.Value : bp.Value) : under;
            var bRot = br.HasValue ? (follow ? sRot * Quaternion.Euler(br.Value) : Quaternion.Euler(br.Value)) : sRot;
            var bScale = Vec(e, "button-scale") ?? Vector3.one;
            var buttonX = ButtonLayout(e);
            DrawButtonRow(frame * Matrix4x4.TRS(bPos, bRot, bScale), buttonX, "Buttons");

            // More copies of the row (button-2-position, button-3-...), by consecutive numbers, as
            // core.js parseParams reads them: a row is there while its position is set. Each gets
            // a drag handle (OnSceneGui), as the SDK has none unless the snippet adds a <bs-gizmo>.
            var rowRots = new List<KeyValuePair<int, Quaternion>>();
            for (int n = 2; n < 100; n++)
            {
                var xp = SetVec(e, $"button-{n}-position");
                if (!xp.HasValue) break;
                var xr = SetVec(e, $"button-{n}-rotation");
                var xPos = follow ? sPos + sRot * xp.Value : xp.Value;
                var xRot = xr.HasValue ? (follow ? sRot * Quaternion.Euler(xr.Value) : Quaternion.Euler(xr.Value)) : sRot;
                var xScale = Vec(e, $"button-{n}-scale") ?? Vector3.one;
                DrawButtonRow(frame * Matrix4x4.TRS(xPos, xRot, xScale), buttonX, $"Buttons {n}");
                rowRots.Add(new KeyValuePair<int, Quaternion>(n, xRot));
                if (used)
                    _extraRows.Add(new RowSpot { instanceId = snippet.InstanceId, n = n, pos = xPos, rot = xRot, follow = follow, sPos = sPos, sRot = sRot });
            }

            // Playlist panel (playlist-panel.js): a world position, or an offset from the screen.
            float ps = FirstNumber(e, "playlist-panel-scale", 1f);
            float pw = PanelWidth * ps;
            var pSize = new Vector2(pw, pw * PanelAspect);
            Vector3? worldPos = follow ? null : Vec(e, "playlist-panel-position");
            var offset = follow
                ? (Vec(e, "playlist-panel-position") ?? Vec(e, "playlist-panel-offset"))
                : Vec(e, "playlist-panel-offset");
            var defaultOffset = new Vector3(sScale.x * 0.5f + 0.1f + pw * 0.5f, 0, -0.15f);
            var pEuler = Vec(e, "playlist-panel-rotation");
            Vector3 pPos;
            Quaternion pRot;
            if (worldPos.HasValue)
            {
                pPos = worldPos.Value;
                pRot = pEuler.HasValue ? Quaternion.Euler(pEuler.Value) : sRot;
            }
            else
            {
                pPos = sPos + sRot * (offset ?? defaultOffset);
                pRot = sRot * Quaternion.Euler(pEuler ?? new Vector3(0, 20, 0));
            }
            Rect(frame, pPos, pRot, Vector3.one, pSize, Outline, Fill, "Playlist panel");
            WallGap(frame, pPos, pRot, pSize);

            // The panel's own places for the other rows' Playlist buttons (playlist-panel-N-position)
            // and karaoke's Singers button (singer-panel-position), as playlist-panel.js fixedPlace
            // reads them: a world position (from the screen with controls-follow-screen), turned
            // like the row (or the screen, for the Singers button) unless a rotation is set.
            void OwnPanel(string key, Quaternion defRot, string label)
            {
                var op = SetVec(e, key + "-position");
                if (!op.HasValue) return;
                var oe = SetVec(e, key + "-rotation");
                var oPos = follow ? sPos + sRot * op.Value : op.Value;
                var oRot = oe.HasValue ? (follow ? sRot * Quaternion.Euler(oe.Value) : Quaternion.Euler(oe.Value)) : defRot;
                Rect(frame, oPos, oRot, Vector3.one, pSize, Outline, Color.clear, label);
                WallGap(frame, oPos, oRot, pSize);
            }
            foreach (var row in rowRots)
                OwnPanel($"playlist-panel-{row.Key}", row.Value, $"Playlist panel (Buttons {row.Key})");
            OwnPanel("singer-panel", sRot, karaoke ? "Playlist panel (Singers button)" : "Playlist panel (Singers button, karaoke only)");

            if (Attr(e, "screen-3d").Trim().ToLowerInvariant() == "true") Screen3D(e, snippet.InstanceId, used);

            // Karaoke's Singers button. With a position it's placed in the world (or from the
            // screen, with controls-follow-screen); otherwise it hangs off the buttons.
            var sp = SetVec(e, "singer-button-position");
            var sr = SetVec(e, "singer-button-rotation");
            Vector3 gPos, gScale;
            Quaternion gRot;
            if (sp.HasValue)
            {
                gPos = follow ? sPos + sRot * sp.Value : sp.Value;
                gRot = sr.HasValue && !follow ? Quaternion.Euler(sr.Value) : sRot * Quaternion.Euler(sr ?? SingerTilt);
                gScale = Vector3.one;
            }
            else
            {
                var local = new Vector3(0, -sScale.y * ButtonsDrop, -3);
                gPos = bPos + bRot * Vector3.Scale(bScale, local);
                gRot = bRot * Quaternion.Euler(sr ?? SingerTilt);
                gScale = bScale;
            }
            Rect(frame, gPos, gRot, gScale, SingerSize, SingerOutline, karaoke ? SingerFill : Color.clear,
                karaoke ? "Singers button" : "Singers button (karaoke only)");

            // Remembered for the drag handle, which OnSceneGui draws after this on every event, not only repaints.
            _singer = karaoke && used
                ? new SingerSpot
                {
                    instanceId = snippet.InstanceId, pos = gPos, rot = gRot, follow = follow, sPos = sPos, sRot = sRot,
                    // Once it has a position the button no longer turns with the buttons, so the first
                    // drag also saves the turn it has now, if its rotation would otherwise change.
                    keepRot = !sp.HasValue && Quaternion.Angle(gRot,
                        sr.HasValue && !follow ? Quaternion.Euler(sr.Value) : sRot * Quaternion.Euler(sr ?? SingerTilt)) > 0.01f
                }
                : null;
        }

        /// <summary>
        /// The 3D screen: its outline (a ring for the domes), and the spot people watch it from, which gets a
        /// drag handle (OnSceneGui). Always world values, as screen-3d.js reads them.
        /// </summary>
        /// <param name="e">Snippet XML element.</param>
        /// <param name="instanceId">The snippet's ID.</param>
        /// <param name="used">Whether this snippet is the one that loads.</param>
        static void Screen3D(XElement e, string instanceId, bool used)
        {
            var spot = Vec(e, "screen-3d-position") ?? Vector3.zero;
            var rot = Quaternion.Euler(Vec(e, "screen-3d-rotation") ?? new Vector3(0, 180, 0));
            var shape = Attr(e, "screen-3d-shape").Trim().ToLowerInvariant();
            if (shape == "dome" || shape == "360" || shape.StartsWith("half"))
            {
                var middle = spot + rot * new Vector3(0, Screen3DEyes, 0);
                var up = rot * Vector3.up;
                Handles.color = Outline;
                if (shape.StartsWith("half")) Handles.DrawWireArc(middle, up, rot * Vector3.left, 180, Screen3DDome);
                else Handles.DrawWireDisc(middle, up, Screen3DDome);
            }
            else
            {
                float width = Mathf.Clamp(FirstNumber(e, "screen-3d-width", 6f), 3f, 12f);
                var size = new Vector2(width, width * ScreenAspect);
                Rect(Matrix4x4.identity, spot + rot * new Vector3(0, Screen3DBottom + size.y / 2, Screen3DDistance), rot, Vector3.one, size, Outline, Fill, "3D screen");
            }
            Handles.color = Outline;
            Handles.DrawWireDisc(spot, rot * Vector3.up, 0.4f);
            Handles.DrawLine(spot, spot + rot * Vector3.forward);
            Handles.Label(spot, "Watch the 3D screen from here");
            if (used) _screen3D = new Screen3DSpot { instanceId = instanceId, pos = spot, rot = rot };
        }

        /// <summary>Where the 3D screen's watching spot was last drawn, for its drag handle.</summary>
        class Screen3DSpot
        {
            public string instanceId;
            public Vector3 pos;
            public Quaternion rot;
        }

        static Screen3DSpot _screen3D;

        /// <summary>Outlines one row of buttons (the row's matrix puts it in the world) with its label.</summary>
        /// <param name="m">The row's world matrix.</param>
        /// <param name="buttonX">Each button's x (ButtonLayout).</param>
        /// <param name="label">The row's label.</param>
        static void DrawButtonRow(Matrix4x4 m, float[] buttonX, string label)
        {
            using (new Handles.DrawingScope(Outline, m))
            {
                float left = buttonX[0] - IconSize / 2 - 0.02f, right = buttonX[buttonX.Length - 1] + IconSize / 2 + 0.02f;
                RectAt(new Vector2((left + right) / 2, -0.05f), new Vector2(right - left, 0.34f), Fill, Outline);
                foreach (var x in buttonX)
                    RectAt(new Vector2(x, 0), new Vector2(IconSize, IconSize), Color.clear, Outline);
            }
            Handles.color = Outline;
            Handles.Label(m.MultiplyPoint3x4(new Vector3(buttonX[0] - IconSize / 2, 0.2f, 0)), label);
        }

        /// <summary>Where an extra button row (button-N-position) was last drawn, for its drag handle.</summary>
        class RowSpot
        {
            public string instanceId;
            public int n;
            public Vector3 pos, sPos;
            public Quaternion rot, sRot;
            public bool follow;
        }

        static readonly List<RowSpot> _extraRows = new List<RowSpot>();

        // ---- the Singers button's drag handle

        // The SDK only puts handles on positions its <bs-gizmo> lines name. The Singers button has
        // none there, as its default ("0 0 0": hang off the buttons) would put the handle at the
        // origin. This one sits on the button wherever it really is.
        /// <summary>Where the Singers button was last drawn, for its drag handle.</summary>
        class SingerSpot
        {
            public string instanceId;
            public Vector3 pos, sPos;
            public Quaternion rot, sRot;
            public bool follow, keepRot;
        }

        static SingerSpot _singer;

        /// <summary>
        /// Draws the outlines for each selected snippet, then the Singers button's drag handle, and saves
        /// where it's dragged to (and, on the first drag, the turn it has now) as its settings.
        /// </summary>
        /// <param name="view">The Scene view being drawn.</param>
        static void OnSceneGui(SceneView view)
        {
            if (Event.current.type == EventType.Repaint)
            {
                _singer = null;
                _extraRows.Clear();
                _screen3D = null;
                foreach (var selected in Selection.gameObjects)
                {
                    var found = selected ? selected.GetComponent<BSSnippet>() : null;
                    if (found != null) Draw(found);
                }
            }

            var go = Selection.activeGameObject;
            var snippet = go ? go.GetComponent<BSSnippet>() : null;
            if (snippet == null) return;

            // The extra button rows' handles: a world position, or an offset from the screen with
            // controls-follow-screen.
            foreach (var row in _extraRows.ToArray())
            {
                if (row.instanceId != snippet.InstanceId) continue;
                var rowHandleRot = Tools.pivotRotation == PivotRotation.Local ? row.rot : Quaternion.identity;
                EditorGUI.BeginChangeCheck();
                var moved = Handles.PositionHandle(row.pos, rowHandleRot);
                if (!EditorGUI.EndChangeCheck()) continue;
                var rowValue = row.follow ? Quaternion.Inverse(row.sRot) * (moved - row.sPos) : moved;
                SnippetHtmlSync.SetAttribute(row.instanceId, $"button-{row.n}-position", Format(rowValue));
                row.pos = moved;
            }

            var spot3D = _screen3D;
            if (spot3D != null && spot3D.instanceId == snippet.InstanceId)
            {
                EditorGUI.BeginChangeCheck();
                var spotMoved = Handles.PositionHandle(spot3D.pos, Tools.pivotRotation == PivotRotation.Local ? spot3D.rot : Quaternion.identity);
                if (EditorGUI.EndChangeCheck())
                {
                    SnippetHtmlSync.SetAttribute(spot3D.instanceId, "screen-3d-position", Format(spotMoved));
                    spot3D.pos = spotMoved;
                }
            }

            var s = _singer;
            if (s == null) return;
            if (snippet.InstanceId != s.instanceId) return;

            var handleRot = Tools.pivotRotation == PivotRotation.Local ? s.rot : Quaternion.identity;
            EditorGUI.BeginChangeCheck();
            var world = Handles.PositionHandle(s.pos, handleRot);
            if (!EditorGUI.EndChangeCheck()) return;

            // With controls-follow-screen it's an offset from the screen; otherwise a world position.
            var value = s.follow ? Quaternion.Inverse(s.sRot) * (world - s.sPos) : world;
            if (s.keepRot)
            {
                // Relative to the screen with controls-follow-screen, as the player reads it then.
                var rot = s.follow ? Quaternion.Inverse(s.sRot) * s.rot : s.rot;
                SnippetHtmlSync.SetAttribute(s.instanceId, "singer-button-rotation", Format(rot.eulerAngles));
                s.keepRot = false;
            }
            SnippetHtmlSync.SetAttribute(s.instanceId, "singer-button-position", Format(value));
            s.pos = world;
        }

        /// <summary>
        /// The x of each button under the screen, as core.js's screenButtonLayout: the original row, or
        /// with Reload (after Playlist) and Play/Pause (before the skips) when they're on.
        /// </summary>
        /// <param name="e">Snippet XML element.</param>
        static float[] ButtonLayout(XElement e)
        {
            bool playPause = Flag(e, "play-pause-button", true);
            bool reload = Flag(e, "reload-button", true);
            if (!playPause && !reload) return OriginalButtonX;
            const float Step = 0.24f, Gap = 0.31f, Centre = 0.03f;
            var groups = new[] { reload ? 2 : 1, playPause ? 3 : 2, 3 };
            var xs = new List<float>();
            float x = 0;
            for (int g = 0; g < groups.Length; g++)
            {
                if (g > 0) x += Gap - Step;
                for (int k = 0; k < groups[g]; k++) { xs.Add(x); x += Step; }
            }
            float shift = Centre - (x - Step) / 2;
            for (int k = 0; k < xs.Count; k++) xs[k] += shift;
            return xs.ToArray();
        }

        /// <summary>
        /// A vector as a setting's text, rounded to 3 decimals. "0 0 0" means the default, so a value that
        /// rounds to it is nudged.
        /// </summary>
        /// <param name="v">The vector.</param>
        static string Format(Vector3 v)
        {
            var n = new[] { v.x, v.y, v.z }.Select(x => Mathf.Round(x * 1000f) / 1000f).ToArray();
            if (n.All(x => x == 0)) n[1] = 0.001f;
            return string.Join(" ", n.Select(x => x.ToString(CultureInfo.InvariantCulture)));
        }

        // ---- the GameObject's own transform

        static readonly Color MovedColor = new Color(1f, 0.85f, 0.2f, 1f);
        // Objects already warned about in the Console, so several selected at once each warn once.
        static readonly System.Collections.Generic.HashSet<int> _warnedMoved = new System.Collections.Generic.HashSet<int>();

        /// <summary>
        /// When the snippet's GameObject (with its parents) isn't at the world's origin, labels it
        /// and draws a line from it to the origin, and says once in the Console that moving it
        /// doesn't move the player.
        /// </summary>
        /// <param name="t">The snippet's transform.</param>
        static void WarnIfMoved(Transform t)
        {
            bool moved = t.position.sqrMagnitude > 1e-6f || Quaternion.Angle(t.rotation, Quaternion.identity) > 0.01f;
            int key = t.GetInstanceID(); // once per object, not on every frame of a drag
            if (!moved) { _warnedMoved.Remove(key); return; }

            Handles.color = MovedColor;
            Handles.DrawDottedLine(t.position, Vector3.zero, 4f);
            Handles.Label(t.position, "Fire-V-Player ignores where this object is.\nThe orange outlines show where it really goes\n(measured from the world origin). The blue SDK\ngizmos are off by this object's position.");
            if (!_warnedMoved.Add(key)) return;
            Debug.LogWarning($"[Fire-V-Player] '{t.name}' is at {t.position} (rotation {t.rotation.eulerAngles}) in the world, but the player " +
                             "never sees this object: its position, rotation and scale settings are measured from the world origin. The orange " +
                             "outlines show where it will really be; the SDK's blue gizmos are off by this object's position. To make them " +
                             "agree, put this object (and its parents) at 0 0 0 with no rotation.", t);
        }

        // ---- copies

        /// <summary>Whether an element is a Fire-V-Player snippet, whatever case its name is in.</summary>
        static bool IsFireVPlayer(XElement e) => string.Equals(Attr(e, "name"), SnippetName, StringComparison.OrdinalIgnoreCase);

        static int _warnedCount;

        /// <summary>
        /// Only the first Fire-V-Player in index.html loads (snippet.js and the SDK's single-instance rule),
        /// so extra copies, such as ones left behind by deleted or unsaved objects, do nothing. Warns once
        /// in the Console each time the number of copies changes.
        /// </summary>
        /// <param name="e">The selected snippet's element.</param>
        /// <returns>Whether this element is the one that loads.</returns>
        static bool WarnAboutCopies(XElement e)
        {
            XElement first = null;
            int count = 0;
            foreach (var other in SnippetHtmlSync.All())
            {
                if (!IsFireVPlayer(other)) continue;
                if (first == null) first = other;
                count++;
            }
            if (count > 1 && count != _warnedCount)
                Debug.LogWarning($"[Fire-V-Player] {SnippetHtmlSync.AssetPath} has {count} Fire-V-Player snippets; only the first one loads. " +
                                 "Delete the extra objects, or remove the extra <bs-snippet name=\"fire-v-player\"> entries between the snippet " +
                                 "section markers (on Creator SDK 4.0.24 or newer: Creator SDK > Setup > Tools > Recover orphaned snippets > Remove).");
            _warnedCount = count;
            return first == null || first == e;
        }

        // ---- drawing

        /// <summary>
        /// Draws a transformed oriented rectangle with an outline and text label in the scene.
        /// </summary>
        /// <param name="frame">Base transform matrix.</param>
        /// <param name="pos">Local position offset.</param>
        /// <param name="rot">Local rotation.</param>
        /// <param name="scale">Local scale.</param>
        /// <param name="size">2D width and height dimensions.</param>
        /// <param name="outline">Outline color.</param>
        /// <param name="fill">Interior fill color.</param>
        /// <param name="label">Text label displayed above the rectangle.</param>
        static void Rect(Matrix4x4 frame, Vector3 pos, Quaternion rot, Vector3 scale, Vector2 size, Color outline, Color fill, string label)
        {
            var m = frame * Matrix4x4.TRS(pos, rot, scale);
            using (new Handles.DrawingScope(outline, m))
                RectAt(Vector2.zero, size, fill, outline);
            Handles.color = outline;
            Handles.Label(m.MultiplyPoint3x4(new Vector3(-size.x / 2, size.y / 2 + 0.08f, 0)), label);
        }

        /// <summary>
        /// Draws a solid 2D rectangle with an outline around a given center point.
        /// </summary>
        /// <param name="centre">Center coordinates in local space.</param>
        /// <param name="size">Width and height of the rectangle.</param>
        /// <param name="fill">Fill color.</param>
        /// <param name="outline">Outline color.</param>
        static void RectAt(Vector2 centre, Vector2 size, Color fill, Color outline)
        {
            var h = size * 0.5f;
            var corners = new[]
            {
                new Vector3(centre.x - h.x, centre.y - h.y, 0),
                new Vector3(centre.x - h.x, centre.y + h.y, 0),
                new Vector3(centre.x + h.x, centre.y + h.y, 0),
                new Vector3(centre.x + h.x, centre.y - h.y, 0),
            };
            // Drawn twice: solid where nothing is in front of it, and dotted with a fainter fill where a
            // mesh hides it. So where it meets a wall shows as an edge, and a screen behind the room's
            // walls is still easy to see.
            var zTest = Handles.zTest;
            var colour = Handles.color;
            try
            {
                Handles.zTest = CompareFunction.LessEqual;
                Handles.DrawSolidRectangleWithOutline(corners, fill, outline);
                Handles.zTest = CompareFunction.Greater;
                Handles.DrawSolidRectangleWithOutline(corners, Faded(fill, HiddenAlpha), Color.clear);
                Handles.color = outline;
                for (int i = 0; i < corners.Length; i++)
                    Handles.DrawDottedLine(corners[i], corners[(i + 1) % corners.Length], 4f);
            }
            finally
            {
                Handles.zTest = zTest;
                Handles.color = colour;
            }
        }

        /// <summary>A colour with its alpha scaled.</summary>
        static Color Faded(Color c, float alpha) => new Color(c.r, c.g, c.b, c.a * alpha);

        /// <summary>
        /// Shows how far the wall behind a rectangle (screen or panel) is, measured from its centre and
        /// corners straight out of its back, and warns when it's so close the wall may flicker through
        /// it, or when it has gone into the wall. Only meshes with a collider count.
        /// </summary>
        /// <param name="frame">Base transform matrix.</param>
        /// <param name="pos">The rectangle's centre.</param>
        /// <param name="rot">Its rotation (the viewer is on its -Z side, so the wall is along +Z).</param>
        /// <param name="size">Its width and height.</param>
        static void WallGap(Matrix4x4 frame, Vector3 pos, Quaternion rot, Vector2 size)
        {
            var m = frame * Matrix4x4.TRS(pos, rot, Vector3.one);
            var back = m.MultiplyVector(Vector3.forward).normalized;
            var centre = m.MultiplyPoint3x4(Vector3.zero);
            // Objects moved in the editor reach physics only when it's told.
            Physics.SyncTransforms();

            var c = GapAt(centre, back);
            var h = size * 0.48f; // just inside the edges, so a frame round the wall's opening isn't hit
            float? near = c, far = c;
            bool allHit = c.HasValue;
            foreach (var corner in new[] { new Vector3(-h.x, -h.y), new Vector3(-h.x, h.y), new Vector3(h.x, h.y), new Vector3(h.x, -h.y) })
            {
                var d = GapAt(m.MultiplyPoint3x4(corner), back);
                if (!d.HasValue) { allHit = false; continue; }
                near = near.HasValue ? Mathf.Min(near.Value, d.Value) : d;
                far = far.HasValue ? Mathf.Max(far.Value, d.Value) : d;
            }

            // At the centre, where the line to the wall starts: under the screen are the buttons.
            var labelAt = centre;
            if (!near.HasValue)
            {
                GapLabel(labelAt, $"No wall within {WallLookAhead:0.#} m behind (walls need a collider)", GapNone);
                return;
            }

            string text;
            Color colour;
            if (float.IsNegativeInfinity(near.Value))
            {
                text = $"More than {Cm(WallDeepLookBack)} into the wall: move it forward out of it";
                colour = GapWarn;
            }
            else if (near.Value < 0)
            {
                text = $"{Cm(-near.Value)} into the wall: move it {Cm(-near.Value + SuggestedGap)} forward";
                colour = GapWarn;
            }
            else if (near.Value < SuggestedGap * 0.5f)
            {
                text = $"{Cm(near.Value)} from the wall: too close, it may flicker. Leave about {Cm(SuggestedGap)}";
                colour = GapWarn;
            }
            else
            {
                text = c.HasValue ? $"Wall {Cm(c.Value)} behind" : $"Wall {Cm(near.Value)} behind";
                colour = GapGood;
            }
            // Corners at different distances: it isn't parallel to the wall (or the wall isn't flat).
            if (allHit && !float.IsInfinity(near.Value) && far.Value - near.Value > 0.005f) text += $" (corners {Cm(near.Value)} to {Cm(far.Value)}: not parallel)";
            else if (!allHit) text += " (not all of it is in front of the wall)";

            Handles.color = colour;
            if (c.HasValue && !float.IsInfinity(c.Value)) Handles.DrawDottedLine(centre, centre + back * c.Value, 2f);
            GapLabel(labelAt, text, colour);
        }

        static GUIStyle _gapStyle;

        /// <summary>
        /// The distance label: large bold text on a dark box, the same size on screen at any zoom or
        /// scale, just under a point (so the move handle there doesn't cover it).
        /// </summary>
        /// <param name="at">The point in the world it hangs under.</param>
        /// <param name="text">What it says.</param>
        /// <param name="colour">The text's colour.</param>
        static void GapLabel(Vector3 at, string text, Color colour)
        {
            var cam = Camera.current;
            // Behind the Scene view's camera: nowhere to put it.
            if (cam != null && cam.WorldToViewportPoint(at).z <= 0) return;
            if (_gapStyle == null)
            {
                var background = new Texture2D(1, 1) { hideFlags = HideFlags.HideAndDontSave };
                background.SetPixel(0, 0, new Color(0f, 0f, 0f, 0.75f));
                background.Apply();
                _gapStyle = new GUIStyle(EditorStyles.boldLabel)
                {
                    fontSize = 16,
                    alignment = TextAnchor.MiddleCenter,
                    padding = new RectOffset(10, 10, 5, 5),
                    wordWrap = false,
                };
                _gapStyle.normal.background = background;
            }
            _gapStyle.normal.textColor = colour;
            var content = new GUIContent(text);
            var size = _gapStyle.CalcSize(content);
            var p = HandleUtility.WorldToGUIPoint(at);
            Handles.BeginGUI();
            GUI.Label(new Rect(p.x - size.x / 2, p.y + 40, size.x, size.y), content, _gapStyle);
            Handles.EndGUI();
        }

        /// <summary>
        /// The distance from a point to the nearest surface straight behind it, or (negative) how far it has
        /// gone into a wall: negative infinity when it's deeper in than can be measured. Null when there's none.
        /// </summary>
        /// <param name="from">The point.</param>
        /// <param name="back">The direction behind it.</param>
        static float? GapAt(Vector3 from, Vector3 back)
        {
            // A ray doesn't hit the collider it starts in, so a point deep inside a wall would see no wall
            // (or one further behind). For each collider the point is really inside (not just touching),
            // measure back to the face it went in through; moving out of the deepest clears them all.
            float? depth = null;
            foreach (var col in Physics.OverlapSphere(from, 0.0005f, Physics.DefaultRaycastLayers, QueryTriggerInteraction.Ignore))
            {
                if (!Contains(col, from)) continue;
                var ray = new Ray(from - back * WallDeepLookBack, back);
                // No face within reach (the ray starts inside it too): deeper than that, by how much isn't known.
                var d = col.Raycast(ray, out var hit, WallDeepLookBack) ? WallDeepLookBack - hit.distance : float.PositiveInfinity;
                if (!depth.HasValue || d > depth.Value) depth = d;
            }
            if (depth.HasValue) return -depth.Value;

            var start = from - back * WallLookBack;
            float? best = null;
            foreach (var hit in Physics.RaycastAll(start, back, WallLookBack + WallLookAhead, Physics.DefaultRaycastLayers, QueryTriggerInteraction.Ignore))
            {
                var d = hit.distance - WallLookBack;
                if (!best.HasValue || Mathf.Abs(d) < Mathf.Abs(best.Value)) best = d;
            }
            return best;
        }

        /// <summary>
        /// Whether a point is inside a collider, not only near its surface. Only solid colliders have an
        /// inside: a mesh collider that isn't convex (or a terrain) is just a surface.
        /// </summary>
        /// <param name="col">The collider.</param>
        /// <param name="p">The point.</param>
        static bool Contains(Collider col, Vector3 p)
        {
            if (!(col is BoxCollider || col is SphereCollider || col is CapsuleCollider || col is MeshCollider mesh && mesh.convex)) return false;
            // The closest point on a solid collider to a point inside it is the point itself.
            return (col.ClosestPoint(p) - p).sqrMagnitude < 1e-10f;
        }

        /// <summary>A distance in centimetres, to a tenth.</summary>
        static string Cm(float metres) => (metres * 100f).ToString("0.0", CultureInfo.InvariantCulture) + " cm";

        // ---- reading the snippet's values (Unity axes, as typed in the inspector)

        /// <summary>
        /// Reads a trimmed XML attribute value from a snippet element.
        /// </summary>
        /// <param name="e">Snippet XML element.</param>
        /// <param name="name">Attribute name.</param>
        /// <returns>Trimmed string value or empty string if missing.</returns>
        static string Attr(XElement e, string name) => ((string)e.Attribute(name) ?? "").Trim();

        /// <summary>
        /// Reads a true/false setting as core.js's setOrDefault does: missing gives the default,
        /// "true"/"false" in any case count as written, and empty (an unticked checkbox) is false.
        /// </summary>
        /// <param name="e">Snippet XML element.</param>
        /// <param name="name">Attribute name.</param>
        /// <param name="fallback">Value when the attribute is missing or something else.</param>
        static bool Flag(XElement e, string name, bool fallback)
        {
            if (e.Attribute(name) == null) return fallback;
            var v = Attr(e, name).ToLowerInvariant();
            if (v == "true") return true;
            if (v == "false" || v == "") return false;
            return fallback;
        }

        /// <summary>
        /// Parses whitespace- or comma-delimited numbers from a snippet attribute.
        /// </summary>
        /// <param name="e">Snippet XML element.</param>
        /// <param name="name">Attribute name.</param>
        /// <returns>Array of parsed floats, or null if empty or invalid.</returns>
        static float[] Numbers(XElement e, string name)
        {
            var parts = Attr(e, name).Split(new[] { ' ', ',', '\t', '\n', '\r' }, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 0) return null;
            var result = new float[parts.Length];
            for (int i = 0; i < parts.Length; i++)
                if (!float.TryParse(parts[i], NumberStyles.Float, CultureInfo.InvariantCulture, out result[i])) return null;
            return result;
        }

        /// <summary>
        /// Parses a 3D vector from an attribute string (supporting 1 or 3 numbers).
        /// </summary>
        /// <param name="e">Snippet XML element.</param>
        /// <param name="name">Attribute name.</param>
        /// <returns>Vector3 if valid, or null if missing.</returns>
        static Vector3? Vec(XElement e, string name)
        {
            var n = Numbers(e, name);
            if (n == null) return null;
            if (n.Length == 1) return new Vector3(n[0], n[0], n[0]);
            if (n.Length >= 3) return new Vector3(n[0], n[1], n[2]);
            return null;
        }

        /// <summary>
        /// Parses a 3D vector, treating '0 0 0' as empty (indicating fallback to default).
        /// </summary>
        /// <param name="e">Snippet XML element.</param>
        /// <param name="name">Attribute name.</param>
        /// <returns>Vector3 if non-zero, or null if zero or missing.</returns>
        static Vector3? SetVec(XElement e, string name)
        {
            var v = Vec(e, name);
            // Exactly zero, as snippet.js and core.js read it (Unity's != is approximate).
            return v.HasValue && (v.Value.x != 0f || v.Value.y != 0f || v.Value.z != 0f) ? v : null;
        }

        /// <summary>
        /// Reads the first numeric value from an attribute or falls back to a default value.
        /// </summary>
        /// <param name="e">Snippet XML element.</param>
        /// <param name="name">Attribute name.</param>
        /// <param name="fallback">Fallback value to return if missing or zero.</param>
        /// <returns>Parsed float or fallback.</returns>
        static float FirstNumber(XElement e, string name, float fallback)
        {
            var n = Numbers(e, name);
            return n != null && n[0] != 0 ? n[0] : fallback;
        }
    }

    /// <summary>
    /// What every snippet setting is now, kept in step with index.html so Undo can put back what it was.
    /// It lives only in memory (a ScriptableSingleton survives script reloads, not restarts).
    /// </summary>
    sealed class FireVPlayerSnippetUndoState : ScriptableSingleton<FireVPlayerSnippetUndoState>
    {
        // "instance\nattribute", the value, and whether the attribute is there at all (a list of strings
        // can't hold null).
        public List<string> keys = new List<string>();
        public List<string> values = new List<string>();
        public List<bool> present = new List<bool>();
        // A stamp that changes with every recorded change, so every Undo record holds the one it was made
        // with (Unity records only the fields a change touches). Below the last Snapshot's stamp, the values
        // are from before it (see FireVPlayerSnippetUndo.Snapshot).
        public int epoch;
    }

    /// <summary>
    /// Undo and Redo for snippet settings. The Creator SDK keeps them in index.html and leaves them out of
    /// Undo on purpose, so Ctrl+Z after changing a snippet's position in the inspector, or dragging its gizmo,
    /// skipped that change and undid whatever came before it. This records each change as it happens (a drag,
    /// or a quick run of typing in one field, is one step) and puts the values back on Undo and Redo. Works for
    /// every snippet, not only Fire-V-Player.
    /// </summary>
    [InitializeOnLoad]
    static class FireVPlayerSnippetUndo
    {
        // Changes to the same setting this close together (seconds) are one Undo step.
        const double MergeWithin = 1.0;

        static bool _applying;
        static string _lastKey;
        static double _lastTime;
        static int _lastGroup = -1;

        /// <summary>Follows every snippet setting change and every Undo or Redo.</summary>
        static FireVPlayerSnippetUndo()
        {
            SnippetHtmlSync.Changed += OnChanged;
            Undo.undoRedoPerformed += OnUndoRedo;
            // After a script reload, match the file as it is now.
            EditorApplication.delayCall += Snapshot;
        }

        /// <summary>The settings as they are now, which Undo records.</summary>
        static FireVPlayerSnippetUndoState State => FireVPlayerSnippetUndoState.instance;

        /// <summary>Whether a setting is one Undo looks after (not the snippet's id or name).</summary>
        /// <param name="attribute">Attribute name.</param>
        static bool Tracked(string attribute) =>
            attribute != SnippetHtmlSync.InstanceAttribute && attribute != "name";

        // Kept outside the state, so Undo can't put them back: the last stamp handed out, and the stamp
        // of the last Snapshot. Undoing or redoing to values recorded before that Snapshot brings back a
        // stamp below it, which shows they're stale.
        const string EpochKey = "FireVPlayer.SnippetUndo.Epoch";
        const string SnapshotEpochKey = "FireVPlayer.SnippetUndo.SnapshotEpoch";

        /// <summary>A new stamp, higher than every one before it in this editor session.</summary>
        static int NextEpoch()
        {
            var epoch = SessionState.GetInt(EpochKey, 0) + 1;
            SessionState.SetInt(EpochKey, epoch);
            return epoch;
        }

        /// <summary>
        /// Copies every snippet's settings into the state, without an Undo step. Undo steps recorded
        /// before it hold values from before, so they're removed, and any Unity keeps are ignored
        /// (OnUndoRedo checks the stamp).
        /// </summary>
        static void Snapshot()
        {
            var s = State;
            Undo.ClearUndo(s);
            var epoch = NextEpoch();
            SessionState.SetInt(SnapshotEpochKey, epoch);
            s.epoch = epoch;
            _lastKey = null;
            _lastGroup = -1;
            s.keys.Clear();
            s.values.Clear();
            s.present.Clear();
            try
            {
                foreach (var e in SnippetHtmlSync.All())
                {
                    var id = (string)e.Attribute(SnippetHtmlSync.InstanceAttribute);
                    if (string.IsNullOrEmpty(id)) continue;
                    foreach (var a in e.Attributes())
                    {
                        if (!Tracked(a.Name.LocalName)) continue;
                        s.keys.Add(id + "\n" + a.Name.LocalName);
                        s.values.Add(a.Value);
                        s.present.Add(true);
                    }
                }
            }
            catch (Exception) { /* index.html didn't load: nothing to track */ }
        }

        /// <summary>
        /// Records a snippet setting's change as an Undo step (merged with the one before when it's the same
        /// setting moments later). Anything else that changes index.html, such as a snippet added, removed or
        /// reloaded, starts tracking afresh.
        /// </summary>
        /// <param name="kind">What changed.</param>
        /// <param name="instanceId">The snippet's id.</param>
        /// <param name="attribute">The setting that changed.</param>
        static void OnChanged(SnippetHtmlSync.ChangeKind kind, string instanceId, string attribute)
        {
            if (_applying) return;
            // Snippets added, removed or reloaded from disk: follow the file, without an Undo step.
            if (kind != SnippetHtmlSync.ChangeKind.AttributeSet || string.IsNullOrEmpty(instanceId) || string.IsNullOrEmpty(attribute))
            {
                Snapshot();
                return;
            }
            if (!Tracked(attribute)) return;
            var element = SnippetHtmlSync.Get(instanceId);
            if (element == null) return;
            var value = (string)element.Attribute(attribute);

            var s = State;
            var key = instanceId + "\n" + attribute;
            var i = s.keys.IndexOf(key);
            if (i < 0)
            {
                // A setting the snippet didn't have: before this change it was missing.
                s.keys.Add(key);
                s.values.Add("");
                s.present.Add(false);
                i = s.keys.Count - 1;
            }
            if (s.present[i] == (value != null) && s.values[i] == (value ?? "")) return;

            // The state still holds the old value, so recording it now is what Undo puts back.
            var snippetName = (string)element.Attribute("name") ?? "snippet";
            Undo.RecordObject(s, $"Change {snippetName} {attribute}");
            s.values[i] = value ?? "";
            s.present[i] = value != null;
            s.epoch = NextEpoch(); // changed too, so the record holds the stamp from before this change

            var group = Undo.GetCurrentGroup();
            var now = EditorApplication.timeSinceStartup;
            if (key == _lastKey && now - _lastTime < MergeWithin && _lastGroup >= 0 && _lastGroup < group)
            {
                Undo.CollapseUndoOperations(_lastGroup);
                group = _lastGroup;
            }
            _lastKey = key;
            _lastTime = now;
            _lastGroup = group;
        }

        /// <summary>Puts every setting Undo or Redo changed back into index.html.</summary>
        static void OnUndoRedo()
        {
            _lastKey = null;
            _lastGroup = -1;
            var s = State;
            // Values from before the last Snapshot: leave index.html as it is and track it again.
            if (s.epoch < SessionState.GetInt(SnapshotEpochKey, int.MaxValue))
            {
                Snapshot();
                return;
            }
            _applying = true;
            try
            {
                for (var i = 0; i < s.keys.Count; i++)
                {
                    var parts = s.keys[i].Split('\n');
                    if (parts.Length != 2) continue;
                    var element = SnippetHtmlSync.Get(parts[0]);
                    if (element == null) continue;
                    var want = s.present[i] ? s.values[i] : null;
                    if ((string)element.Attribute(parts[1]) != want) SnippetHtmlSync.SetAttribute(parts[0], parts[1], want);
                }
            }
            catch (Exception ex) { Debug.LogWarning("[Fire-V-Player] Couldn't undo a snippet setting: " + ex.Message); }
            finally { _applying = false; }
            SceneView.RepaintAll();
        }
    }
}
