using System.Runtime.Loader;
using Godot;
using Path = System.IO.Path;

public partial class Export : Node
{
    public override void _Ready()
    {
        string[] args = OS.GetCmdlineUserArgs();
        string game = args[0];
        var context = AssemblyLoadContext.GetLoadContext(typeof(Export).Assembly)!;
        context.Resolving += (loader, name) =>
        {
            string path = Path.Combine(game, "data_sts2_windows_x86_64", name.Name + ".dll");
            return File.Exists(path) ? loader.LoadFromAssemblyPath(path) : null;
        };

        try
        {
            if (!ProjectSettings.LoadResourcePack(Path.Combine(game, "SlayTheSpire2.pck")))
                throw new IOException("无法加载游戏资源包。");
            Catalog.Write(game, args[1]);
            GetTree().Quit();
        }
        catch (Exception error)
        {
            GD.PrintErr(error);
            GetTree().Quit(1);
        }
    }
}
