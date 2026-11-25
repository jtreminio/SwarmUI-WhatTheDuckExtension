using System.IO;
using Newtonsoft.Json.Linq;
using SwarmUI.Builtin_ComfyUIBackend;
using SwarmUI.Core;
using SwarmUI.Utils;

namespace WhatTheDuck;

internal static class MiniMaxImageTextEncoder
{
    internal const string Default = "32b";
    private const string FeatureId = "clipproj";
    private const string ProjectionNode = "ClipProjApply";
    private const string ProjectionFolder = "clip_projections";
    private const string ProjectionBaseUrl = "https://huggingface.co/NicoLab28/ClipProj-MiniMax-H3/resolve/main/";
    private const string EncoderBaseUrl = "https://huggingface.co/Comfy-Org/Qwen3-VL/resolve/main/text_encoders/";

    internal static volatile string Selection = Default;
    internal static bool Installed => ComfyUIBackendExtension.FeaturesSupported.Contains(FeatureId);

    internal static bool IsValid(string selection) => selection is Default or "8b" or "4b";

    internal static void Register()
    {
        if (!InstallableFeatures.ComfyFeatures.ContainsKey(FeatureId))
        {
            InstallableFeatures.RegisterInstallableFeature(new(
                "ComfyUI-ClipProj",
                FeatureId,
                "https://github.com/nicolab28/ComfyUI-ClipProj",
                "NicoLab28",
                "Install ComfyUI-ClipProj for MiniMax H3's 8B and 4B text encoders? SwarmUI will restart its managed ComfyUI backends."));
        }
        ComfyUIBackendExtension.NodeToFeatureMap[ProjectionNode] = FeatureId;
        if (!ComfyUISelfStartBackend.FoldersToForwardInComfyPath.Contains(ProjectionFolder))
        {
            ComfyUISelfStartBackend.FoldersToForwardInComfyPath.Add(ProjectionFolder);
        }

        // Apply the projection after SwarmUI loads the base models and before it applies LoRAs.
        WorkflowGenerator.AddModelGenStep(LoadProjectedEncoder, -20);
    }

    private static void LoadProjectedEncoder(WorkflowGenerator generator)
    {
        string selection = Selection;
        if (selection == Default || !generator.IsMiniMaxH3Image())
        {
            return;
        }
        if (WorkflowGenerator.RestrictCustomNodes || !generator.Features.Contains(FeatureId))
        {
            throw new SwarmUserErrorException(
                "MiniMax H3 Image's 8B and 4B text encoders require ComfyUI-ClipProj. Install it in WhatTheDuck Settings or select 32B.");
        }

        (string encoderName, string encoderHash, string projectionHash) = selection == "8b"
            ? ("qwen3vl_8b_int8_convrot.safetensors",
                "8bfd0f6e12abf2d2d697ecc888e5e90b0d6741d6708f05799f53afa560452e8f",
                "9304d6002db92eb1ac58dac917864b3f8b96bf0d65fd889e6f20de18413a091c")
            : ("qwen3vl_4b_fp8_scaled.safetensors",
                "54bd5144df0bbc25dd6ccadfcb826b521445a1b06ae5a42570bdd2974ca87094",
                "feef06ef3b9aede3b1f3331b71eebbc873e21a867d73bcf40ea2c0b007270693");
        WorkflowGenerator.ModelLoadHelpers helpers = new(generator);
        // The projection is calibrated for this encoder size, even when a preset sets Qwen Model.
        string clipName = helpers.RequireClipModel(encoderName, EncoderBaseUrl + encoderName, encoderHash, null);
        string projectionName = $"mmh3-{selection}-ClipProj-v3-mlp.safetensors";
        string directory = Utilities.CombinePathWithAbsolute(Program.ServerSettings.Paths.ActualModelRoot, ProjectionFolder);
        Directory.CreateDirectory(directory);
        generator.DownloadModel(projectionName, Path.Join(directory, projectionName), ProjectionBaseUrl + projectionName, projectionHash);

        helpers.LoadClip("minimax", clipName);
        string projection = generator.CreateNode(ProjectionNode, new JObject
        {
            ["clip"] = generator.LoadingClip,
            ["projection"] = projectionName
        });
        generator.LoadingClip = [projection, 0];
    }
}
