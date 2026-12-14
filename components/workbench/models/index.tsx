"use client";

import React from "react";
import type { ComponentSpec } from "@/types/components";
import { GhostWrap } from "./parts";
import { DirectionalAntennaModel, RxAntennaModel, AntennaModel, IsotropicAntennaModel, ArduinoModel, ConnectorBoardModel, DevBoardModel, Esp32DevKitModel, MatchingBoardModel, ModuleBoardModel } from "./boards";
import { CeramicCapModel, DiodeModel, ElectrolyticModel, LedModel, PotModel, ResistorModel, SupercapModel } from "./passives";
import { BatteryModel, BenchSupplyModel, DipModel, GroundModel, MosfetModel, PanelSwitchModel, TransistorModel } from "./semis";
import { DisplayModel, GateModel, InstrumentModel, MeterModel, OscillatorCanModel } from "./instruments";
import { IcDipModel, InductorModel, TactileButtonModel, To220RegulatorModel, ZenerModel } from "./hardware";
import { assetFor } from "@/lib/assets/component-assets";
import { GlbAsset } from "./glb";

type ModelProps = Record<string, string | number | boolean>;

interface Props {
  spec: ComponentSpec;
  ghost?: boolean;
  ghostColor?: string;
  /** Draws the pin labels of a development board as the active layer. */
  pinsActive?: boolean;
  /** Component values, so markings follow the real part (resistor bands, labels). */
  props?: ModelProps;
}

/**
 * Every spec id maps to a hand-built procedural model. Nothing renders as a
 * plain coloured box: the fallback still produces a manufactured-looking PCB.
 */
export function buildComponentModel(spec: ComponentSpec, pinsActive = false, props?: ModelProps): React.ReactElement {
  const size = spec.model.size;
  const color = spec.model.color;
  const accent = spec.model.accent;

  switch (spec.id) {
    // ---- power -------------------------------------------------------------
    case "battery":
      return <BatteryModel size={size} color={color} />;
    case "dc-source":
      return <BenchSupplyModel size={size} />;
    case "ground":
      return <GroundModel size={size} />;
    case "switch":
      return <PanelSwitchModel size={size} />;
    case "regulator":
      return <To220RegulatorModel size={size} label="AMS1117" />;
    case "pushbutton":
      return <TactileButtonModel size={size} accent={accent} pressed={Boolean(props?.pressed)} />;
    case "inductor":
      return <InductorModel size={size} accent={color} />;
    case "zener-diode":
      return <ZenerModel size={size} accent={accent} />;

    // ---- passives ----------------------------------------------------------
    case "resistor":
      return <ResistorModel size={size} accent={color} value={Number(props?.resistance ?? 10000)} />;
    case "pot":
      return <PotModel size={size} />;
    case "capacitor":
      return <CeramicCapModel size={size} accent={accent} />;
    case "electrolytic":
      return <ElectrolyticModel size={size} accent={accent} label="100µF" />;
    case "supercapacitor":
      return <SupercapModel size={size} accent={accent} />;
    case "matching-network":
      return <MatchingBoardModel size={size} />;

    // ---- semiconductors ----------------------------------------------------
    case "diode":
      return <DiodeModel size={size} accent={accent} />;
    case "schottky-diode":
      return <DiodeModel size={size} accent={accent} schottky />;
    case "led":
      return <LedModel size={size} accent={accent} />;
    case "npn":
      return <TransistorModel size={size} accent={accent} />;
    case "pnp":
      return <TransistorModel size={size} accent={accent} pnp />;
    case "mosfet-n":
      return <MosfetModel size={size} accent={accent} />;
    case "pmos":
      return <MosfetModel size={size} accent={accent} pnp />;
    case "low-power-mcu":
      return <IcDipModel size={size} label="MSP430G2553" pins={20} color={color} accent={accent} />;

    // ---- microcontrollers --------------------------------------------------
    case "arduino":
      return <ArduinoModel size={size} pinsActive={pinsActive} />;
    case "esp32":
      return <Esp32DevKitModel size={size} accent={accent} pinsActive={pinsActive} />;
    case "binary-controller":
      return <DevBoardModel size={size} title="BACKSCATTER CTRL" chipLabel="TAG MCU" accent={accent} />;

    // ---- antennas ----------------------------------------------------------
    case "antenna":
      return <AntennaModel size={size} accent={accent} />;
    case "rx-antenna":
      return <RxAntennaModel size={size} accent={accent} />;
    case "directional-antenna":
      return <DirectionalAntennaModel size={size} accent={accent} />;
    case "isotropic-antenna":
      return <IsotropicAntennaModel size={size} />;

    // ---- RF sources and modules -------------------------------------------
    case "rf-transmitter":
      return <ModuleBoardModel size={size} color="#123a46" accent={accent} chipLabel="PA-915" title="CW TX MODULE" connector="sma" />;
    case "lora-transmitter":
      return <ModuleBoardModel size={size} color="#2a1440" accent="#a855f7" chipLabel="SX1276" title="CHIRP TX" connector="sma" />;
    case "rf-generator":
      return <ModuleBoardModel size={size} color="#1e2634" accent="#94a3b8" chipLabel="DDS" title="SIGNAL GEN" connector="sma" />;
    case "harvester-module":
      return <ModuleBoardModel size={size} color="#2a1440" accent="#a855f7" chipLabel="RECT" title="RF HARVESTER" connector="header" />;
    case "modulator-module":
      return <ModuleBoardModel size={size} color="#123a46" accent="#a855f7" chipLabel="MOD" title="BACKSCATTER MOD" connector="header" />;
    case "rf-input":
      return <ConnectorBoardModel size={size} color="#2c3644" accent={accent} />;
    case "digital-control":
      return <ModuleBoardModel size={size} color="#1c2634" accent={accent} chipLabel="BUF" title="CTRL BUFFER" connector="header" pads={false} />;
    case "rf-switch":
      return <IcDipModel size={size} label="PE4259" pins={6} color="#0f172a" accent={accent} />;

    // ---- receiver and digital ---------------------------------------------
    case "comparator":
      return <ModuleBoardModel size={size} color="#123a46" accent={accent} chipLabel="LM393" title="COMPARATOR" connector="header" />;
    case "binary-decoder":
      return <ModuleBoardModel size={size} color="#123a46" accent={accent} chipLabel="DEC" title="BIT DECODER" connector="header" />;
    case "logic-input":
      return <PanelSwitchModel size={size} />;
    case "logic-output":
      return <DisplayModel size={size} accent={accent} text="BIT" bezel="#0b1220" />;
    case "not-gate":
      return <GateModel size={size} label="74HC04" />;
    case "and-gate":
      return <GateModel size={size} label="74HC08" />;
    case "or-gate":
      return <GateModel size={size} label="74HC32" />;
    case "xor-gate":
      return <GateModel size={size} label="74HC86" />;
    case "signal-conditioning":
      return <ModuleBoardModel size={size} color="#123a46" accent={accent} chipLabel="RC FILTER" title="DETECTOR OUT" connector="header" />;
    case "clock":
      return <OscillatorCanModel size={size} />;

    // ---- display and output ------------------------------------------------
    case "binary-display":
      return <DisplayModel size={size} accent={accent} text="10110010" />;
    case "digital-monitor":
      return <DisplayModel size={size} accent={accent} text="BIT 0" />;
    case "oscilloscope":
      return <InstrumentModel size={size} accent={accent} title="DSO" readout="CH1" knobs={3} bnc />;
    case "rssi-meter":
      return <InstrumentModel size={size} accent={accent} title="RSSI" readout="-19.5" knobs={1} bnc />;
    case "voltmeter":
      return <MeterModel size={size} accent={accent} readout="2.61 V" />;
    case "ammeter":
      return <MeterModel size={size} accent={accent} readout="2.0 µA" />;
    case "energy-monitor":
      return <InstrumentModel size={size} accent="#a855f7" title="ENERGY" readout="8.6 µW" knobs={1} />;
  }

  // ---- shape fallback keeps any future spec presentable --------------------
  switch (spec.model.shape) {
    case "module":
      return <ModuleBoardModel size={size} color={color} accent={accent} title={spec.name.slice(0, 12).toUpperCase()} />;
    case "mcu":
      return <DevBoardModel size={size} color={color} accent={accent} title={spec.name.slice(0, 12).toUpperCase()} />;
    case "battery":
      return <BatteryModel size={size} color={color} />;
    case "cylinder":
    case "can":
    case "cap":
      return <ElectrolyticModel size={size} accent={accent} />;
    case "diode":
      return <DiodeModel size={size} accent={accent} />;
    case "ic":
      return <DipModel size={size} label={spec.name.slice(0, 8).toUpperCase()} color={color} accent={accent} />;
    case "antenna":
      return <AntennaModel size={size} accent={accent} />;
    case "meter":
      return <InstrumentModel size={size} accent={accent} title={spec.name.slice(0, 8).toUpperCase()} />;
    case "display":
      return <DisplayModel size={size} accent={accent} text="" />;
    case "coil":
      return <MatchingBoardModel size={size} />;
    case "switch":
      return <PanelSwitchModel size={size} />;
    case "board":
    default:
      return <ModuleBoardModel size={size} color={color} accent={accent} title={spec.name.slice(0, 12).toUpperCase()} connector="none" />;
  }
}

export function ComponentModel({ spec, ghost = false, ghostColor = "#22d3ee", pinsActive = false, props }: Props) {
  const model = buildComponentModel(spec, pinsActive, props);
  if (ghost) return <GhostWrap color={ghostColor}>{model}</GhostWrap>;
  // A shipped GLB asset takes over when the asset manager names one; the
  // procedural model above is the fallback for every other component.
  const asset = assetFor(spec.id);
  return <GlbAsset asset={asset.model} fallback={model} />;
}
