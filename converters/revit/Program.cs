// rfa2obj: a Revit family or project (.rfa / .rvt) to a raw OBJ, without Revit.
// Reads the file with RvtIO (MIT, github.com/IOExtend/RvtIO).
//
// Two sources of shapes:
//  1. ElementMeshes: the triangles of the drawable model elements (walls, doors... in a project).
//  2. Element.Geometry: the decoded faces every element holds. A family keeps its nested parts as
//     symbols (geometry in their own frame) and places them with instances whose own faces are
//     already in the family's coordinates, so symbols that something places are left out.
//     Faces are flat polygons (outer loop, optional holes); they are written as n-gons and
//     tidy.py (Blender) triangulates them.
// Revit works in feet, Z up; the OBJ is in metres, Y up (x, z, -y).
using System.Globalization;
using System.Text;
using RvtIO;
using RvtIO.Meshes;
using RvtIO.Model;

if (args.Length < 1) { Console.Error.WriteLine("usage: rfa2obj <file.rfa|file.rvt> [out.obj]"); return 1; }
var input = args[0];
var output = args.Length > 1 ? args[1] : Path.ChangeExtension(input, ".obj");
var inv = CultureInfo.InvariantCulture;
const double FT = 0.3048;

var doc = RvtDocument.Open(input, new RvtReaderOptions { R22Layout = true });
string Safe(string? s) => string.IsNullOrWhiteSpace(s) ? "part" : new string(s.Select(c => char.IsLetterOrDigit(c) || c == '-' ? c : '_').ToArray());

var obj = new StringBuilder();
obj.AppendLine($"# {Path.GetFileName(input)} via rfa2obj (RvtIO); metres, Y up");
int vbase = 1, faces = 0, objects = 0;
string V(double x, double y, double z) => string.Format(inv, "v {0:0.#######} {1:0.#######} {2:0.#######}", x * FT, z * FT, -y * FT);

// 1. drawable elements as triangles
var set = ElementMeshes.Extract(doc);
var meshed = new HashSet<long>();
foreach (var el in set.Elements)
{
    var name = Safe(doc.GetElement(el.ElementId)?.Name) + "_" + el.ElementId;
    void Tri(TriangleMesh m, Func<double, double, double, (double, double, double)> xf, bool flip)
    {
        var p = m.Positions.ToArray(); var ix = m.Indices.ToArray(); int n = p.Length / 3;
        for (int i = 0; i < n; i++) { var (x, y, z) = xf(p[3 * i], p[3 * i + 1], p[3 * i + 2]); obj.AppendLine(V(x, y, z)); }
        for (int t = 0; t + 2 < ix.Length; t += 3)
        {
            int a = ix[t] + vbase, b = ix[t + 1] + vbase, c = ix[t + 2] + vbase;
            if (flip) (b, c) = (c, b);
            obj.AppendLine($"f {a} {b} {c}"); faces++;
        }
        vbase += n;
    }
    if (el.Meshes.Count == 0 && el.Placements.Count == 0) continue;
    obj.AppendLine($"o {name}"); objects++; meshed.Add(el.ElementId);
    foreach (var m in el.Meshes) Tri(m, (x, y, z) => (x, y, z), false);
    foreach (var pl in el.Placements)
    {
        if (!set.Symbols.TryGetValue(pl.SymbolId, out var sym)) continue;
        var T = pl.Transform;
        foreach (var m in sym) Tri(m, (x, y, z) => (
            T.Origin.X + T.BasisX.X * x + T.BasisY.X * y + T.BasisZ.X * z,
            T.Origin.Y + T.BasisX.Y * x + T.BasisY.Y * y + T.BasisZ.Y * z,
            T.Origin.Z + T.BasisX.Z * x + T.BasisY.Z * y + T.BasisZ.Z * z), T.Determinant < 0);
    }
}

// 2. decoded faces of everything else
var placed = new HashSet<int>(doc.Elements.Where(e => e.Geometry?.Instances != null)
    .SelectMany(e => e.Geometry!.Instances!).Select(i => i.SymbolId));
int skippedSymbols = 0;
foreach (var e in doc.Elements)
{
    var g = e.Geometry;
    if (g?.Faces == null || g.Faces.Count == 0 || meshed.Contains(e.ElementId)) continue;
    if (placed.Contains(e.Id)) { skippedSymbols++; continue; }
    obj.AppendLine($"o {Safe(e.Name)}_{e.Id}"); objects++;
    foreach (var f in g.Faces)
    {
        var loops = new List<List<double[]>>();
        if (f.OuterVertices is { Count: >= 3 }) loops.Add(f.OuterVertices);
        if (loops.Count == 0) continue;
        if (f.InnerVertices != null) loops.AddRange(f.InnerVertices.Where(l => l.Count >= 3));
        // holes: one polygon per loop, tidy.py turns a face with holes into one cut face
        for (int li = 0; li < loops.Count; li++)
        {
            var loop = loops[li].ToList();
            if (loop.Count > 3 && Same(loop[0], loop[^1])) loop.RemoveAt(loop.Count - 1);
            foreach (var p in loop) obj.AppendLine(V(p[0], p[1], p[2]));
            var idx = Enumerable.Range(vbase, loop.Count).ToList();
            // keep the loop counter-clockwise around the face normal
            if (f.Normal != null && Dot(Newell(loop), f.Normal) < 0) idx.Reverse();
            obj.AppendLine((li == 0 ? "f " : "# hole f ") + string.Join(' ', idx));
            vbase += loop.Count; if (li == 0) faces++;
        }
    }
}

File.WriteAllText(output, obj.ToString());

// 3. Revit materials, written beside the OBJ as <out>.mats.json for tidy.py:
//    every material element (name, shading colour, transparency, smoothness) and, per written object,
//    the material it was traced to. Only one chain is trusted: object -> placed symbol that is itself a
//    material-category element -> its ELEM_TYPE_PARAM = the material. STRUCTURAL_MATERIAL_PARAM is not used:
//    in families it reads as the file's first material on everything (FirstLane: Glass - Clear on the cabinets).
//    Revit's textures live in Autodesk's material library, not in the file, so there are none to write.
int? PInt(Element? e, string name)
{
    var p = e?.Parameters.FirstOrDefault(q => q.Definition?.Name == name);
    if (p == null) return null;
    try { return p.AsInteger(); } catch { return null; }
}
bool IsMat(Element? e) => e?.Parameters.Any(q => q.Definition?.Name == "MATERIAL_NAME") == true;
var mats = doc.Elements.Where(IsMat).ToList();
int? MatOf(Element e)
{
    foreach (var i in e.Geometry?.Instances ?? new())
    {
        var s = doc.GetElement(i.SymbolId);
        var t = PInt(s, "ELEM_TYPE_PARAM");
        if (t != null && IsMat(doc.GetElement(t.Value))) return t;
    }
    return null;
}
var js = new StringBuilder("{\"materials\":[");
js.AppendJoin(',', mats.Select(m =>
{
    int c = PInt(m, "MATERIAL_PARAM_COLOR") ?? 0x808080;   // 0x00BBGGRR
    string F(double v) => v.ToString("0.###", inv);
    return $"{{\"id\":{m.Id},\"name\":\"{(m.Name ?? "Material").Replace("\"", "'")}\",\"rgb\":[{F((c & 255) / 255.0)},{F((c >> 8 & 255) / 255.0)},{F((c >> 16 & 255) / 255.0)}]," +
           $"\"transparency\":{F((PInt(m, "MATERIAL_PARAM_TRANSPARENCY") ?? 0) / 100.0)},\"smoothness\":{F((PInt(m, "MATERIAL_PARAM_SMOOTHNESS") ?? 50) / 100.0)}}}";
}));
js.Append("],\"objects\":{");
var traced = new List<string>();
foreach (var line in obj.ToString().Split('\n').Where(l => l.StartsWith("o ")))
{
    var oname = line[2..].Trim();
    if (!int.TryParse(oname[(oname.LastIndexOf('_') + 1)..], out var eid)) continue;
    var e = doc.GetElement(eid); var m = e == null ? null : MatOf(e);
    if (m != null) traced.Add($"\"{oname}\":{m}");
}
js.AppendJoin(',', traced).Append("}}");
File.WriteAllText(Path.ChangeExtension(output, ".mats.json"), js.ToString());
Console.WriteLine($"{mats.Count} Revit materials, {traced.Count} objects traced to one");
Console.WriteLine($"{objects} objects, {faces} faces ({skippedSymbols} nested symbols drawn through their instances) -> {output}");
return faces > 0 ? 0 : 4;

static bool Same(double[] a, double[] b) => Math.Abs(a[0] - b[0]) + Math.Abs(a[1] - b[1]) + Math.Abs(a[2] - b[2]) < 1e-9;
static double Dot(double[] a, double[] b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
static double[] Newell(List<double[]> l)
{
    var n = new double[3];
    for (int i = 0; i < l.Count; i++)
    {
        var a = l[i]; var b = l[(i + 1) % l.Count];
        n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    }
    return n;
}
