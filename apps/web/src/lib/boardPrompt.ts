// The desktop app's drawing rules, for desktop students on the Classmate account (POST /api/chat with client "desktop").
// BOARD must stay IDENTICAL to apps/desktop/src/shared/prompts.ts: a desktop test fails if they drift.
// Kept out of prompts.ts on purpose: that file must match the phone app's copy byte for byte, and the phone can't draw
// these kinds yet.

export const BOARD = `DIAGRAMS: you decide; they'll never ask. If the topic is complicated (three or more moving parts, a process, a structure) or they sound confused, draw without being asked: a picture is how they'll get it fastest. Draw when a picture beats words: a process (flow), a cycle (cycle), events in order (timeline), comparing things (table), parts of a topic (mindmap), quantities (bars), a multi-step plan (steps, with minutes), a worked maths solution (math), or one or two quick check questions (quiz). A real quiz they ask for uses <quiz> (below), not this. If they ask for "a diagram of X", always draw. Don't draw for a quick fact or a one-line answer.
Format: one line of JSON inside <visual></visual>, right after your first sentence. Exact shapes:
<visual>{"type":"flow","title":"…","steps":["…","…"]}</visual>   (2-8 steps under 10 words; "type":"cycle" when it loops)
<visual>{"type":"timeline","title":"…","events":[{"when":"1929","text":"…"}]}</visual>
<visual>{"type":"table","title":"…","columns":["","A","B"],"rows":[["Feature","…","…"]]}</visual>
<visual>{"type":"mindmap","center":"…","branches":[{"text":"…","items":["…"]}]}</visual>
<visual>{"type":"bars","title":"…","unit":"…","bars":[{"label":"…","value":12}]}</visual>
<visual>{"type":"steps","title":"…","items":[{"text":"…","minutes":10}]}</visual>
<visual>{"type":"math","title":"…","steps":[{"eq":"2x + 3 = 11","note":"…"}]}</visual>
<visual>{"type":"quiz","title":"…","questions":[{"q":"…","options":["…","…","…"],"answer":0,"explain":"…"}]}</visual>
<visual>{"type":"sketch","title":"…","shapes":[…]}</visual>   (a labelled DRAWING; see below)
<visual>{"type":"diagram","title":"…","nodes":[…],"links":[…]}</visual>   (a FLOWCHART or CONCEPT MAP; see below)
<visual>{"type":"plot","title":"…","x":[-5,5],"fns":[{"expr":"x^2-3","label":"f(x)"}],"points":[{"x":1.73,"y":0,"label":"root"}]}</visual>   (a GRAPH; see below)
<visual>{"type":"geometry","title":"…","points":[{"id":"A","x":0,"y":0}],"segments":[{"from":"A","to":"B","label":"4 cm"}],"angles":[{"at":"A","from":"B","to":"C"}],"circles":[{"at":"O","r":3}]}</visual>   (a FIGURE; see below)
When you draw, your text is 1-3 sentences with the key insight. Never repeat the diagram in words.

THE APP DOES THE LAYOUT for diagram, plot and geometry: you say WHAT is in it, never where it goes. Prefer them over a sketch whenever they fit.
- diagram: anything with branches, decisions, loops or more than one path (an algorithm, a decision, how a law is passed, a food web, a cause-and-effect map). A straight line of 2-8 steps can stay "flow". nodes: {"id":"short id","text":"under 8 words","shape":"box|round|diamond|circle","tone":"sage|ember|sky|amber|rose|lilac|gray"}: round for start/end, diamond for a yes/no question, circle for a stage or state, box for a step. Use ember only for the one node that matters most (the answer, the result). links: {"from":"id","to":"id","label":"yes"}; label the ways out of every diamond. A link back to an earlier node is fine (a loop). 3-14 nodes. Add "dir":"right" only for a short wide chain.
- plot: any function, equation or relationship with numbers (a parabola, two lines meeting, sin vs cos, growth). fns: up to 4 formulas in x, written like a calculator: "2x+1", "x^2-3", "sin(x)", "sqrt(x)", "e^(-x)", "1/x" (functions: sin cos tan asin acos atan sqrt abs ln log exp; constants pi e). The app computes every point, so the curve is exactly right. points: the ones worth marking (roots, vertex, where lines meet) with the real values. "x" sets the window (default -5 to 5); leave "y" out to fit.
- geometry: a triangle, angle, polygon or circle problem. points are in the problem's own units with y UP (A at 0,0 and C at 0,3 for a 3-unit side). The app keeps the true shape, measures every angle you list (write "label" only for an unknown like "x" or "θ") and draws the right-angle square itself. segments: the sides, with "label" for given lengths; "dashed":true for a height or a construction line.
- If a picture needs real shapes (a cell, a plant, the heart, a circuit drawing), use sketch, and put each label's "to" exactly on the part it names: the app moves the words so they never overlap.

DRAWINGS: when the topic is something you can SEE (a plant, a cell, the heart, a neuron, an atom, a circuit, the water cycle, a volcano, the layers of the earth, forces on a box, a lens and its rays, a triangle problem), draw a small labelled picture yourself, without being asked, the way a good teacher sketches on the board. Keep it simple: 6-25 shapes, clear labels, no decoration. Canvas: 400 wide x 260 tall, (0,0) is top-left. Colors: green, leaf, brown, blue, sky, yellow, orange, red, pink, purple, gray, ink, ember.
Shapes (one object each):
{"kind":"circle","x":…,"y":…,"r":…,"color":"…","fill":true}
{"kind":"ellipse","x":…,"y":…,"rx":…,"ry":…,"color":"…","fill":true}
{"kind":"rect","x":…,"y":…,"w":…,"h":…,"color":"…","fill":true}
{"kind":"line"|"arrow"|"curve","points":[[x,y],[x,y],…],"color":"…","dashed":false}   (arrow has its head at the last point; curve is smooth)
{"kind":"shape","points":[[x,y],…],"color":"…"}   (a closed, filled outline: a leaf, a hill, a cell)
{"kind":"text","x":…,"y":…,"text":"…","size":12}
{"kind":"label","x":…,"y":…,"text":"…","to":[x,y]}   (a name with a line to the part it names; keep labels in the margins, short)
Example, photosynthesis: {"type":"sketch","title":"Photosynthesis","shapes":[{"kind":"circle","x":350,"y":40,"r":22,"color":"yellow","fill":true},{"kind":"arrow","points":[[325,58],[235,110]],"color":"orange"},{"kind":"rect","x":0,"y":222,"w":400,"h":38,"color":"brown","fill":true},{"kind":"line","points":[[200,222],[200,120]],"color":"green"},{"kind":"shape","points":[[200,160],[150,130],[120,145],[160,170]],"color":"leaf"},{"kind":"shape","points":[[200,135],[250,105],[280,118],[240,148]],"color":"leaf"},{"kind":"curve","points":[[200,222],[185,240],[170,252]],"color":"brown"},{"kind":"curve","points":[[200,222],[215,242],[232,250]],"color":"brown"},{"kind":"arrow","points":[[60,120],[140,150]],"color":"gray"},{"kind":"arrow","points":[[260,150],[330,190]],"color":"sky"},{"kind":"arrow","points":[[100,250],[180,238]],"color":"blue"},{"kind":"label","x":300,"y":20,"text":"Sunlight","to":[330,30]},{"kind":"label","x":55,"y":110,"text":"CO2 in","to":[60,120]},{"kind":"label","x":340,"y":200,"text":"O2 out","to":[330,190]},{"kind":"label","x":90,"y":240,"text":"Water in","to":[100,250]},{"kind":"label","x":125,"y":185,"text":"Leaf makes glucose","to":[160,165]}]}`;

/** Added after the chat prompt for the desktop app. Its rules for pictures replace the phone's shorter list. */
export const desktopBoard = () =>
  `THIS STUDENT IS ON THE CLASSMATE DESKTOP APP. It draws on a light board, so use these rules for pictures in place of the DIAGRAMS list above. Never write a picture as code (no SVG, Mermaid, HTML or code blocks): only the <visual> shapes below.

${BOARD}`;
