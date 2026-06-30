// Contrast plugin interface definitions.
// Module augmentation on PluginMetadataRegistry has been replaced with
// explicit schema contribution via ContrastPlugin.schemas().

export type WcagPairResultInterface = {
  'after':      number;
  'algorithm':  'wcag21' | 'apca';
  'background': string;
  'before':     number;
  'foreground': string;
  'pass':       boolean;
  'required':   number;
};

export type WcagPairResultSetInterface = {
  'pairs': WcagPairResultInterface[];
};

export type ApcaPairResultInterface = {
  'afterLc':    number;
  'algorithm':  'apca';
  'background': string;
  'beforeLc':   number;
  'foreground': string;
  'pass':       boolean;
  'requiredLc': number;
};

export type ApcaPairResultSetInterface = {
  'pairs': ApcaPairResultInterface[];
};

export type CvdPairWarningInterface = {
  'background':                 string;
  'cvdType':                    string;
  'drop':                       number;
  'dropThreshold':              number;
  'foreground':                 string;
  'minSimulatedContrast':       number;
  'originalLuminanceContrast':  number;
  'simulatedLuminanceContrast': number;
};

export type CvdResultSetInterface = {
  'warnings': CvdPairWarningInterface[];
};

export type WcagMetaSlotInterface = {
  'aa'?:   WcagPairResultSetInterface;
  'aaa'?:  WcagPairResultSetInterface;
  'apca'?: ApcaPairResultSetInterface;
  'cvd'?:  CvdResultSetInterface;
};
