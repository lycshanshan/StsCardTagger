using Godot;
using MegaCrit.Sts2.Core.Models;

internal sealed class Art
{
    private readonly string _root;
    private readonly Dictionary<string, string> _images = [];
    public int BetaCount { get; private set; }

    public Art(string root)
    {
        _root = root;
        Directory.CreateDirectory(Path.Combine(root, "art"));
        Directory.CreateDirectory(Path.Combine(root, "ui"));
        Directory.CreateDirectory(Path.Combine(root, "thumb"));
    }

    public string Portrait(CardModel card, int level)
    {
        string path = card.PortraitPath.Replace("atlases/card_atlas.sprites/", "packed/card_portraits/").Replace(".tres", ".png");
        if (_images.TryGetValue(path, out string? existing)) return existing;
        string source = path;
        if (!ResourceLoader.Exists(source))
        {
            string beta = path.Insert(path.LastIndexOf('/') + 1, "beta/");
            source = ResourceLoader.Exists(beta) ? beta : card.PortraitPath;
            if (source == beta) BetaCount++;
        }
        if (!ResourceLoader.Exists(source)) throw new FileNotFoundException($"{card.Id} 无插画：{source}");
        var texture = ResourceLoader.Load<Texture2D>(source);
        using var picture = ReadTexture(texture);
        string name = card.Id.Entry + (level > 0 ? "-" + level : "") + ".webp";
        string destination = Path.Combine(_root, "art", name);
        if (picture.SaveWebp(destination, true, 0.92f) != Error.Ok) throw new IOException(destination);
        int width = 376;
        picture.Resize(width, picture.GetHeight() * width / picture.GetWidth(), Image.Interpolation.Lanczos);
        string thumb = Path.Combine(_root, "thumb", name);
        if (picture.SaveWebp(thumb, true, 0.87f) != Error.Ok) throw new IOException(thumb);
        _images.Add(path, name);
        return name;
    }

    private readonly Dictionary<string, Image> _atlases = [];

    private Image ReadTexture(Texture2D texture)
    {
        if (texture is not AtlasTexture sprite)
        {
            var image = texture.GetImage();
            if (image.IsCompressed() && image.Decompress() != Error.Ok) throw new IOException(texture.ResourcePath);
            return image;
        }
        // 压缩图集必须先整体解压，再按精灵的矩形范围裁取。
        string path = sprite.Atlas.ResourcePath;
        if (!_atlases.TryGetValue(path, out Image? atlas))
        {
            atlas = sprite.Atlas.GetImage();
            if (atlas.IsCompressed() && atlas.Decompress() != Error.Ok) throw new IOException(path);
            _atlases.Add(path, atlas);
        }
        return atlas.GetRegion((Rect2I)sprite.Region);
    }

    private void Ui(string source, string name)
    {
        var texture = ResourceLoader.Load<Texture2D>("res://images/" + source);
        using var image = ReadTexture(texture);
        string path = Path.Combine(_root, "ui", name + ".png");
        if (image.SavePng(path) != Error.Ok) throw new IOException(path);
    }

    public void ExportUi()
    {
        const string atlas = "atlases/ui_atlas.sprites/card/";
        foreach (string name in new[] { "ironclad", "silent", "regent", "necrobinder", "defect", "fool", "colorless" })
        {
            Ui(name == "fool" ? "packed/energy_icons/energy_fool.png" : atlas + "energy_" + name + ".tres", "energy_" + name);
            if (name != "colorless") Ui("ui/top_panel/character_icon_" + name + ".png", name);
        }
        foreach (string type in new[] { "attack", "skill", "power", "quest" })
        {
            Ui(atlas + $"card_frame_{type}_s.tres", type);
            if (type == "quest") continue;
            Ui(atlas + $"card_portrait_border_{type}_s.tres", "border_" + type);
            Ui($"atlases/compressed_atlas.sprites/ancient_text_bg_{type}.tres", "ancient_" + type);
        }
        Ui("atlases/compressed_atlas.sprites/ancient_card_border.tres", "ancient");
        Ui(atlas + "card_banner.tres", "banner");
        Ui(atlas + "ancient_banner.tres", "ancient_banner");
        Ui(atlas + "card_portrait_border_plaque_s.tres", "plaque");
        Ui("ui/combat/energy_star.png", "star");
    }
}
