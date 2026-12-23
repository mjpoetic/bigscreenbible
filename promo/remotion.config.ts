import { Config } from "@remotion/cli/config";

// Serve promo/assets directly via staticFile("ui-captures/..."), staticFile("brand/..."), etc.
Config.setPublicDir("./assets");
Config.setVideoImageFormat("jpeg");
Config.setOverwriteOutput(true);
