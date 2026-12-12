using System.Text.Encodings.Web;
using System.Text.Json;
using Godot;
using MegaCrit.Sts2.Core.Entities.Cards;
using MegaCrit.Sts2.Core.HoverTips;
using MegaCrit.Sts2.Core.Localization;
using MegaCrit.Sts2.Core.Modding;
using MegaCrit.Sts2.Core.Models;
using MegaCrit.Sts2.Core.Multiplayer.Serialization;
using MegaCrit.Sts2.Core.Saves;
using MegaCrit.Sts2.Core.Saves.Test;
using MegaCrit.Sts2.Core.TestSupport;
using SaveFile = System.IO.File;

internal static class Catalog
{
    private static void Initialize()
    {
        // 图鉴只需要模型和简体中文文本，所有存档操作留在内存中。
        TestMode.IsOn = true;
        var saves = new SaveManager(new MockGodotFileIo("user://catalog"), forceSynchronous: true);
        SaveManager.MockInstanceForTesting(saves);
        typeof(ModManager).GetProperty(nameof(ModManager.State))!.SetValue(null, ModManagerState.Initialized);
        saves.InitProfileId(1);
        saves.InitSettingsDataForTest();
        saves.InitPrefsDataForTest();
        saves.SettingsSave.Language = "zhs";
        LocManager.Initialize();
        AssemblyInfo.Init();
        ModelDb.Init();
        ModelIdSerializationCache.Init();
        ModelDb.InitIds();
        saves.InitProgressData();
    }

    private static IEnumerable<string[]> Explain(CardModel card)
    {
        foreach (var tip in IHoverTip.RemoveDupes(card.HoverTips))
        {
            if (tip is HoverTip { Title: { } name } entry)
                yield return [name, entry.Description];
            if (tip is CardHoverTip related)
                yield return [related.Card.Title, related.Card.GetDescriptionForPile(PileType.None)];
        }
    }

    private static object Face(CardModel card, Art art, int? stage = null)
    {
        var energy = card.EnergyCost;
        return new
        {
            name = card.Title,
            level = stage ?? card.CurrentUpgradeLevel,
            cost = energy.CostsX ? "X" : energy.GetWithModifiers(CostModifiers.None).ToString(),
            stars = card.HasStarCostX ? "X" : card.BaseStarCost.ToString(),
            text = card.GetDescriptionForPile(PileType.None),
            tips = Explain(card).ToArray(),
            image = art.Portrait(card, stage ?? card.CurrentUpgradeLevel)
        };
    }

    private static object ReadCard(CardModel card, Art art)
    {
        List<object> faces = [Face(card, art)];
        var copy = card.ToMutable();
        if (copy is MegaCrit.Sts2.Core.Models.Cards.Wither wither)
        {
            for (int i = 1; i <= 2; i++)
            {
                wither.FakeUpgrade();
                faces.Add(Face(wither, art, i));
            }
        }
        else if (card.IsUpgradable)
        {
            // 多次升级的匕首在三级和六级变更名称与插画。
            int last = Math.Min(6, card.MaxUpgradeLevel);
            for (int i = 1; i <= last; i++)
            {
                copy.UpgradeInternal();
                copy.FinalizeUpgradeInternal();
                faces.Add(Face(copy, art));
            }
        }
        return new
        {
            id = card.Id.ToString(),
            pool = card.Pool.Title,
            visual = card.VisualCardPool.Title,
            type = card.Type.ToString(),
            rarity = card.Rarity.ToString(),
            mode = card.MultiplayerConstraint.ToString(),
            faces
        };
    }

    public static void Write(string game, string output)
    {
        using var release = JsonDocument.Parse(SaveFile.ReadAllText(Path.Combine(game, "release_info.json")));
        string version = release.RootElement.GetProperty("version").GetString()!;
        if (version != "v0.115.0") throw new InvalidDataException("卡库版本需要 v0.115.0。");
        Initialize();
        var art = new Art(output);
        var visible = ModelDb.AllCards.Where(c => c.ShouldShowInCardLibrary).ToArray();
        if (visible.Select(c => c.Id).Distinct().Count() != 716 || visible.Length != 716)
            throw new InvalidDataException($"图鉴卡牌数量异常，读取到 {visible.Length} 张。");
        art.ExportUi();
        // 部分新能力还没有图集图标，悬浮说明读取同一能力的独立图标。
        var icons = ModelDb.AllPowers.Where(p => !ResourceLoader.Exists(p.PackedIconPath)).Select(p =>
        {
            var icon = ResourceLoader.Load<Texture2D>(p.ResolvedBigIconPath);
            icon.TakeOverPath(p.PackedIconPath);
            return icon;
        }).ToList();
        var cards = visible.Select(c => ReadCard(c, art)).ToArray();
        GC.KeepAlive(icons);
        var json = JsonSerializer.Serialize(new { version, cards }, new JsonSerializerOptions
        {
            Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping
        });
        SaveFile.WriteAllText(Path.Combine(output, "cards.json"), json);
        GD.Print($"卡库导出完成：{cards.Length} 张，使用测试版插画 {art.BetaCount} 幅。");
    }
}
