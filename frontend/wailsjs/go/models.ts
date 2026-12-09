export namespace account {
	
	export class User {
	    id: string;
	    email: string;
	    display_name: string;
	    avatar_path?: string;
	    avatar_uri?: string;
	    cover_path?: string;
	    cover_uri?: string;
	    badge_path?: string;
	    badge_uri?: string;
	    created_at: string;
	    updated_at: string;
	
	    static createFrom(source: any = {}) {
	        return new User(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.email = source["email"];
	        this.display_name = source["display_name"];
	        this.avatar_path = source["avatar_path"];
	        this.avatar_uri = source["avatar_uri"];
	        this.cover_path = source["cover_path"];
	        this.cover_uri = source["cover_uri"];
	        this.badge_path = source["badge_path"];
	        this.badge_uri = source["badge_uri"];
	        this.created_at = source["created_at"];
	        this.updated_at = source["updated_at"];
	    }
	}

}

export namespace annotation {
	
	export class Annotation {
	    layer: string;
	    fid: number;
	    record_id: string;
	    record_name: string;
	    lon?: number;
	    lat?: number;
	    category: string;
	    first_category: string;
	    reference_label: string;
	    reference_date: string;
	    notes: string;
	    annotator: string;
	    annotator_account: string;
	    created_at: string;
	    updated_at: string;
	    revision: number;
	
	    static createFrom(source: any = {}) {
	        return new Annotation(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.layer = source["layer"];
	        this.fid = source["fid"];
	        this.record_id = source["record_id"];
	        this.record_name = source["record_name"];
	        this.lon = source["lon"];
	        this.lat = source["lat"];
	        this.category = source["category"];
	        this.first_category = source["first_category"];
	        this.reference_label = source["reference_label"];
	        this.reference_date = source["reference_date"];
	        this.notes = source["notes"];
	        this.annotator = source["annotator"];
	        this.annotator_account = source["annotator_account"];
	        this.created_at = source["created_at"];
	        this.updated_at = source["updated_at"];
	        this.revision = source["revision"];
	    }
	}
	export class Category {
	    id: string;
	    label: string;
	    description: string;
	
	    static createFrom(source: any = {}) {
	        return new Category(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.label = source["label"];
	        this.description = source["description"];
	    }
	}
	export class Draft {
	    layer: string;
	    fid: number;
	    category: string;
	    reference_label: string;
	    reference_date: string;
	    notes: string;
	    opened_at: string;
	
	    static createFrom(source: any = {}) {
	        return new Draft(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.layer = source["layer"];
	        this.fid = source["fid"];
	        this.category = source["category"];
	        this.reference_label = source["reference_label"];
	        this.reference_date = source["reference_date"];
	        this.notes = source["notes"];
	        this.opened_at = source["opened_at"];
	    }
	}
	export class Image {
	    id: number;
	    layer: string;
	    fid: number;
	    side: string;
	    path: string;
	    sha256: string;
	    bytes: number;
	    width?: number;
	    height?: number;
	    origin: string;
	    detail: string;
	    captured_at: string;
	    imagery_date: string;
	    imagery_source: string;
	
	    static createFrom(source: any = {}) {
	        return new Image(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.layer = source["layer"];
	        this.fid = source["fid"];
	        this.side = source["side"];
	        this.path = source["path"];
	        this.sha256 = source["sha256"];
	        this.bytes = source["bytes"];
	        this.width = source["width"];
	        this.height = source["height"];
	        this.origin = source["origin"];
	        this.detail = source["detail"];
	        this.captured_at = source["captured_at"];
	        this.imagery_date = source["imagery_date"];
	        this.imagery_source = source["imagery_source"];
	    }
	}
	export class Entry {
	    annotation?: Annotation;
	    source_image?: Image;
	    reference_image?: Image;
	    revisions: number;
	
	    static createFrom(source: any = {}) {
	        return new Entry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.annotation = this.convertValues(source["annotation"], Annotation);
	        this.source_image = this.convertValues(source["source_image"], Image);
	        this.reference_image = this.convertValues(source["reference_image"], Image);
	        this.revisions = source["revisions"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class FrameImage {
	    path: string;
	    sha256: string;
	    bytes: number;
	    width?: number;
	    height?: number;
	
	    static createFrom(source: any = {}) {
	        return new FrameImage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.sha256 = source["sha256"];
	        this.bytes = source["bytes"];
	        this.width = source["width"];
	        this.height = source["height"];
	    }
	}
	export class Frame {
	    id: number;
	    video_id: number;
	    offset_s: number;
	    image: FrameImage;
	    blurred: boolean;
	    site_label: string;
	    site_id: number;
	    answer: videoframe.Answer;
	    found: municipality.Municipality[];
	    outside_boundaries: boolean;
	    road_km?: number;
	    road_distance_km?: number;
	    test_period: videoframe.TestPeriod;
	    test_period_accepted_at?: string;
	    annotator: string;
	    annotator_account: string;
	    created_at: string;
	    updated_at: string;
	    revision: number;
	
	    static createFrom(source: any = {}) {
	        return new Frame(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.video_id = source["video_id"];
	        this.offset_s = source["offset_s"];
	        this.image = this.convertValues(source["image"], FrameImage);
	        this.blurred = source["blurred"];
	        this.site_label = source["site_label"];
	        this.site_id = source["site_id"];
	        this.answer = this.convertValues(source["answer"], videoframe.Answer);
	        this.found = this.convertValues(source["found"], municipality.Municipality);
	        this.outside_boundaries = source["outside_boundaries"];
	        this.road_km = source["road_km"];
	        this.road_distance_km = source["road_distance_km"];
	        this.test_period = this.convertValues(source["test_period"], videoframe.TestPeriod);
	        this.test_period_accepted_at = source["test_period_accepted_at"];
	        this.annotator = source["annotator"];
	        this.annotator_account = source["annotator_account"];
	        this.created_at = source["created_at"];
	        this.updated_at = source["updated_at"];
	        this.revision = source["revision"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class FrameCheck {
	    reserved: boolean;
	    place_error: string;
	    place?: videoframe.Resolved;
	    test_period?: videoframe.TestPeriod;
	
	    static createFrom(source: any = {}) {
	        return new FrameCheck(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.reserved = source["reserved"];
	        this.place_error = source["place_error"];
	        this.place = this.convertValues(source["place"], videoframe.Resolved);
	        this.test_period = this.convertValues(source["test_period"], videoframe.TestPeriod);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class FrameClimateObservation {
	    id: number;
	    frame_id: number;
	    revision: number;
	    snapshot: climate.Snapshot;
	
	    static createFrom(source: any = {}) {
	        return new FrameClimateObservation(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.frame_id = source["frame_id"];
	        this.revision = source["revision"];
	        this.snapshot = this.convertValues(source["snapshot"], climate.Snapshot);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class FrameDraft {
	    frame_id?: number;
	    video_id?: number;
	    video?: videoframe.Video;
	    offset_s: number;
	    image_path: string;
	    blurred: boolean;
	    site_id?: number;
	    new_site_label: string;
	    answer: videoframe.Answer;
	    accept_test_period: boolean;
	    opened_at: string;
	
	    static createFrom(source: any = {}) {
	        return new FrameDraft(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.frame_id = source["frame_id"];
	        this.video_id = source["video_id"];
	        this.video = this.convertValues(source["video"], videoframe.Video);
	        this.offset_s = source["offset_s"];
	        this.image_path = source["image_path"];
	        this.blurred = source["blurred"];
	        this.site_id = source["site_id"];
	        this.new_site_label = source["new_site_label"];
	        this.answer = this.convertValues(source["answer"], videoframe.Answer);
	        this.accept_test_period = source["accept_test_period"];
	        this.opened_at = source["opened_at"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class FrameRevision {
	    id: number;
	    frame_id: number;
	    revision: number;
	    site_id: number;
	    answer: videoframe.Answer;
	    found: municipality.Municipality[];
	    outside_boundaries: boolean;
	    road_km?: number;
	    road_distance_km?: number;
	    test_period: videoframe.TestPeriod;
	    test_period_accepted_at?: string;
	    annotator: string;
	    annotator_account: string;
	    saved_at: string;
	    opened_at?: string;
	
	    static createFrom(source: any = {}) {
	        return new FrameRevision(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.frame_id = source["frame_id"];
	        this.revision = source["revision"];
	        this.site_id = source["site_id"];
	        this.answer = this.convertValues(source["answer"], videoframe.Answer);
	        this.found = this.convertValues(source["found"], municipality.Municipality);
	        this.outside_boundaries = source["outside_boundaries"];
	        this.road_km = source["road_km"];
	        this.road_distance_km = source["road_distance_km"];
	        this.test_period = this.convertValues(source["test_period"], videoframe.TestPeriod);
	        this.test_period_accepted_at = source["test_period_accepted_at"];
	        this.annotator = source["annotator"];
	        this.annotator_account = source["annotator_account"];
	        this.saved_at = source["saved_at"];
	        this.opened_at = source["opened_at"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class HistoryEntry {
	    revision: number;
	    category: string;
	    reference_label: string;
	    reference_date: string;
	    notes: string;
	    annotator: string;
	    annotator_account: string;
	    source_image_id?: number;
	    reference_image_id?: number;
	    opened_at?: string;
	    saved_at: string;
	
	    static createFrom(source: any = {}) {
	        return new HistoryEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.revision = source["revision"];
	        this.category = source["category"];
	        this.reference_label = source["reference_label"];
	        this.reference_date = source["reference_date"];
	        this.notes = source["notes"];
	        this.annotator = source["annotator"];
	        this.annotator_account = source["annotator_account"];
	        this.source_image_id = source["source_image_id"];
	        this.reference_image_id = source["reference_image_id"];
	        this.opened_at = source["opened_at"];
	        this.saved_at = source["saved_at"];
	    }
	}
	
	export class Imagery {
	    date: string;
	    source: string;
	
	    static createFrom(source: any = {}) {
	        return new Imagery(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.date = source["date"];
	        this.source = source["source"];
	    }
	}
	export class Reference {
	    path: string;
	    sha256: string;
	    bytes: number;
	    status: string;
	    current_sha256: string;
	
	    static createFrom(source: any = {}) {
	        return new Reference(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.sha256 = source["sha256"];
	        this.bytes = source["bytes"];
	        this.status = source["status"];
	        this.current_sha256 = source["current_sha256"];
	    }
	}
	export class VideoState {
	    road: Reference;
	    reserve: Reference;
	    boundaries: Reference;
	    export_dir: string;
	    km_zero: number;
	    km_zero_default: number;
	
	    static createFrom(source: any = {}) {
	        return new VideoState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.road = this.convertValues(source["road"], Reference);
	        this.reserve = this.convertValues(source["reserve"], Reference);
	        this.boundaries = this.convertValues(source["boundaries"], Reference);
	        this.export_dir = source["export_dir"];
	        this.km_zero = source["km_zero"];
	        this.km_zero_default = source["km_zero_default"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Origin {
	    dir: string;
	    name: string;
	    created_at: string;
	    annotator: string;
	    sample_id?: number;
	
	    static createFrom(source: any = {}) {
	        return new Origin(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dir = source["dir"];
	        this.name = source["name"];
	        this.created_at = source["created_at"];
	        this.annotator = source["annotator"];
	        this.sample_id = source["sample_id"];
	    }
	}
	export class LayerSettings {
	    name_column: string;
	    id_column: string;
	    info_columns: string[];
	    hidden_columns: string[];
	
	    static createFrom(source: any = {}) {
	        return new LayerSettings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name_column = source["name_column"];
	        this.id_column = source["id_column"];
	        this.info_columns = source["info_columns"];
	        this.hidden_columns = source["hidden_columns"];
	    }
	}
	export class Settings {
	    annotator: string;
	    categories: Category[];
	    layers: Record<string, LayerSettings>;
	    seed: number;
	
	    static createFrom(source: any = {}) {
	        return new Settings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.annotator = source["annotator"];
	        this.categories = this.convertValues(source["categories"], Category);
	        this.layers = this.convertValues(source["layers"], LayerSettings, true);
	        this.seed = source["seed"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Source {
	    path: string;
	    sha256: string;
	    bytes: number;
	
	    static createFrom(source: any = {}) {
	        return new Source(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.sha256 = source["sha256"];
	        this.bytes = source["bytes"];
	    }
	}
	export class Info {
	    dir: string;
	    kind: string;
	    name: string;
	    created_at: string;
	    source: Source;
	    source_status: string;
	    current_sha256: string;
	    settings: Settings;
	    sampled_layers: string[];
	    second_reading_of?: Origin;
	    video?: VideoState;
	
	    static createFrom(source: any = {}) {
	        return new Info(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dir = source["dir"];
	        this.kind = source["kind"];
	        this.name = source["name"];
	        this.created_at = source["created_at"];
	        this.source = this.convertValues(source["source"], Source);
	        this.source_status = source["source_status"];
	        this.current_sha256 = source["current_sha256"];
	        this.settings = this.convertValues(source["settings"], Settings);
	        this.sampled_layers = source["sampled_layers"];
	        this.second_reading_of = this.convertValues(source["second_reading_of"], Origin);
	        this.video = this.convertValues(source["video"], VideoState);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	export class Pace {
	    timed: number;
	    median_seconds: number;
	
	    static createFrom(source: any = {}) {
	        return new Pace(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.timed = source["timed"];
	        this.median_seconds = source["median_seconds"];
	    }
	}
	
	export class Stratum {
	    value: string;
	    population: number;
	    drawn: number;
	
	    static createFrom(source: any = {}) {
	        return new Stratum(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.value = source["value"];
	        this.population = source["population"];
	        this.drawn = source["drawn"];
	    }
	}
	export class SampleDesign {
	    layer: string;
	    kind: string;
	    condition: string;
	    stratum_column: string;
	    allocation: string;
	    size: number;
	    per_stratum: number;
	    origin?: Origin;
	
	    static createFrom(source: any = {}) {
	        return new SampleDesign(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.layer = source["layer"];
	        this.kind = source["kind"];
	        this.condition = source["condition"];
	        this.stratum_column = source["stratum_column"];
	        this.allocation = source["allocation"];
	        this.size = source["size"];
	        this.per_stratum = source["per_stratum"];
	        this.origin = this.convertValues(source["origin"], Origin);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Sample {
	    id: number;
	    design: SampleDesign;
	    seed: number;
	    population: number;
	    strata: Stratum[];
	    created_at: string;
	    answers_before: number;
	    superseded_at?: string;
	
	    static createFrom(source: any = {}) {
	        return new Sample(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.design = this.convertValues(source["design"], SampleDesign);
	        this.seed = source["seed"];
	        this.population = source["population"];
	        this.strata = this.convertValues(source["strata"], Stratum);
	        this.created_at = source["created_at"];
	        this.answers_before = source["answers_before"];
	        this.superseded_at = source["superseded_at"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class SecondReading {
	    dir: string;
	    name: string;
	    layer: string;
	    size: number;
	
	    static createFrom(source: any = {}) {
	        return new SecondReading(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dir = source["dir"];
	        this.name = source["name"];
	        this.layer = source["layer"];
	        this.size = source["size"];
	    }
	}
	
	export class Site {
	    id: number;
	    label: string;
	    created_at: string;
	    frames: number;
	
	    static createFrom(source: any = {}) {
	        return new Site(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.label = source["label"];
	        this.created_at = source["created_at"];
	        this.frames = source["frames"];
	    }
	}
	
	
	export class Summary {
	    fid: number;
	    category: string;
	    saved: boolean;
	    has_source_image: boolean;
	    has_reference_image: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Summary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.fid = source["fid"];
	        this.category = source["category"];
	        this.saved = source["saved"];
	        this.has_source_image = source["has_source_image"];
	        this.has_reference_image = source["has_reference_image"];
	    }
	}
	export class VideoRow {
	    id: number;
	    key: string;
	    url: string;
	    platform: string;
	    published_as_shown: string;
	    published_date: string;
	    file_sha256: string;
	    file_bytes?: number;
	    created_at: string;
	    frames: number;
	
	    static createFrom(source: any = {}) {
	        return new VideoRow(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.key = source["key"];
	        this.url = source["url"];
	        this.platform = source["platform"];
	        this.published_as_shown = source["published_as_shown"];
	        this.published_date = source["published_date"];
	        this.file_sha256 = source["file_sha256"];
	        this.file_bytes = source["file_bytes"];
	        this.created_at = source["created_at"];
	        this.frames = source["frames"];
	    }
	}

}

export namespace climate {
	
	export class Measurement {
	    key: string;
	    label: string;
	    value?: number;
	    unit: string;
	    period: string;
	    source: string;
	    reason: string;
	
	    static createFrom(source: any = {}) {
	        return new Measurement(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.label = source["label"];
	        this.value = source["value"];
	        this.unit = source["unit"];
	        this.period = source["period"];
	        this.source = source["source"];
	        this.reason = source["reason"];
	    }
	}
	export class Source {
	    dataset: string;
	    version: string;
	    provider: string;
	    resolution: string;
	    attribution: string;
	    license: string;
	    status: string;
	    reason: string;
	
	    static createFrom(source: any = {}) {
	        return new Source(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dataset = source["dataset"];
	        this.version = source["version"];
	        this.provider = source["provider"];
	        this.resolution = source["resolution"];
	        this.attribution = source["attribution"];
	        this.license = source["license"];
	        this.status = source["status"];
	        this.reason = source["reason"];
	    }
	}
	export class Snapshot {
	    frame_id: number;
	    revision: number;
	    recorded_date: string;
	    recorded_time: string;
	    date_source: string;
	    latitude?: number;
	    longitude?: number;
	    point_source: string;
	    km_stated?: number;
	    km_reference: string;
	    km_zero?: number;
	    point_uncertainty_km?: number;
	    retrieved_at: string;
	    timezone: string;
	    status: string;
	    reason: string;
	    sources: Source[];
	    measurements: Measurement[];
	
	    static createFrom(source: any = {}) {
	        return new Snapshot(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.frame_id = source["frame_id"];
	        this.revision = source["revision"];
	        this.recorded_date = source["recorded_date"];
	        this.recorded_time = source["recorded_time"];
	        this.date_source = source["date_source"];
	        this.latitude = source["latitude"];
	        this.longitude = source["longitude"];
	        this.point_source = source["point_source"];
	        this.km_stated = source["km_stated"];
	        this.km_reference = source["km_reference"];
	        this.km_zero = source["km_zero"];
	        this.point_uncertainty_km = source["point_uncertainty_km"];
	        this.retrieved_at = source["retrieved_at"];
	        this.timezone = source["timezone"];
	        this.status = source["status"];
	        this.reason = source["reason"];
	        this.sources = this.convertValues(source["sources"], Source);
	        this.measurements = this.convertValues(source["measurements"], Measurement);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace exports {
	
	export class AgreementLayer {
	    layer: string;
	    records: number;
	    pairs: number;
	    agreeing: number;
	    share: number;
	    low: number;
	    high: number;
	
	    static createFrom(source: any = {}) {
	        return new AgreementLayer(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.layer = source["layer"];
	        this.records = source["records"];
	        this.pairs = source["pairs"];
	        this.agreeing = source["agreeing"];
	        this.share = source["share"];
	        this.low = source["low"];
	        this.high = source["high"];
	    }
	}
	export class AgreementResult {
	    dir: string;
	    files: string[];
	    second: string;
	    layers: AgreementLayer[];
	
	    static createFrom(source: any = {}) {
	        return new AgreementResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dir = source["dir"];
	        this.files = source["files"];
	        this.second = source["second"];
	        this.layers = this.convertValues(source["layers"], AgreementLayer);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class LayerResult {
	    layer: string;
	    records: number;
	    revisions: number;
	    without_position: number;
	
	    static createFrom(source: any = {}) {
	        return new LayerResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.layer = source["layer"];
	        this.records = source["records"];
	        this.revisions = source["revisions"];
	        this.without_position = source["without_position"];
	    }
	}
	export class Result {
	    dir: string;
	    files: string[];
	    layers: LayerResult[];
	
	    static createFrom(source: any = {}) {
	        return new Result(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dir = source["dir"];
	        this.files = source["files"];
	        this.layers = this.convertValues(source["layers"], LayerResult);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class VideoResult {
	    dir: string;
	    files: string[];
	    frames: number;
	    sites: number;
	
	    static createFrom(source: any = {}) {
	        return new VideoResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dir = source["dir"];
	        this.files = source["files"];
	        this.frames = source["frames"];
	        this.sites = source["sites"];
	    }
	}

}

export namespace gpkg {
	
	export class BBox {
	    min_x: number;
	    min_y: number;
	    max_x: number;
	    max_y: number;
	
	    static createFrom(source: any = {}) {
	        return new BBox(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.min_x = source["min_x"];
	        this.min_y = source["min_y"];
	        this.max_x = source["max_x"];
	        this.max_y = source["max_y"];
	    }
	}
	export class Column {
	    name: string;
	    type: string;
	
	    static createFrom(source: any = {}) {
	        return new Column(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.type = source["type"];
	    }
	}
	export class Geometry {
	    type: string;
	    coordinates?: any;
	    geometries?: Geometry[];
	
	    static createFrom(source: any = {}) {
	        return new Geometry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.coordinates = source["coordinates"];
	        this.geometries = this.convertValues(source["geometries"], Geometry);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Feature {
	    type: string;
	    id: number;
	    geometry: Geometry;
	    properties: Record<string, any>;
	
	    static createFrom(source: any = {}) {
	        return new Feature(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.id = source["id"];
	        this.geometry = this.convertValues(source["geometry"], Geometry);
	        this.properties = source["properties"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class FeatureCollection {
	    type: string;
	    features: Feature[];
	    truncated: boolean;
	
	    static createFrom(source: any = {}) {
	        return new FeatureCollection(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.features = this.convertValues(source["features"], Feature);
	        this.truncated = source["truncated"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class Layer {
	    name: string;
	    title: string;
	    description: string;
	    geometry_column: string;
	    geometry_type: string;
	    srs: string;
	    primary_key: string;
	    columns: Column[];
	    feature_count: number;
	    spatial_index: boolean;
	    problem: string;
	
	    static createFrom(source: any = {}) {
	        return new Layer(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.title = source["title"];
	        this.description = source["description"];
	        this.geometry_column = source["geometry_column"];
	        this.geometry_type = source["geometry_type"];
	        this.srs = source["srs"];
	        this.primary_key = source["primary_key"];
	        this.columns = this.convertValues(source["columns"], Column);
	        this.feature_count = source["feature_count"];
	        this.spatial_index = source["spatial_index"];
	        this.problem = source["problem"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Row {
	    fid: number;
	    position?: number[];
	    values: any[];
	
	    static createFrom(source: any = {}) {
	        return new Row(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.fid = source["fid"];
	        this.position = source["position"];
	        this.values = source["values"];
	    }
	}
	export class Table {
	    layer: string;
	    columns: Column[];
	    rows: Row[];
	
	    static createFrom(source: any = {}) {
	        return new Table(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.layer = source["layer"];
	        this.columns = this.convertValues(source["columns"], Column);
	        this.rows = this.convertValues(source["rows"], Row);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace imagery {
	
	export class Source {
	    date: string;
	    sensor: string;
	    product: string;
	    provider: string;
	    resolution_m: number;
	    accuracy_m: number;
	    min_level: number;
	    max_level: number;
	
	    static createFrom(source: any = {}) {
	        return new Source(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.date = source["date"];
	        this.sensor = source["sensor"];
	        this.product = source["product"];
	        this.provider = source["provider"];
	        this.resolution_m = source["resolution_m"];
	        this.accuracy_m = source["accuracy_m"];
	        this.min_level = source["min_level"];
	        this.max_level = source["max_level"];
	    }
	}

}

export namespace main {
	
	export class UnreadProject {
	    dir: string;
	    name: string;
	    reason: string;
	
	    static createFrom(source: any = {}) {
	        return new UnreadProject(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dir = source["dir"];
	        this.name = source["name"];
	        this.reason = source["reason"];
	    }
	}
	export class ActivityDay {
	    day: string;
	    count: number;
	
	    static createFrom(source: any = {}) {
	        return new ActivityDay(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.day = source["day"];
	        this.count = source["count"];
	    }
	}
	export class RecentProject {
	    dir: string;
	    name: string;
	    opened_at: string;
	    account?: string;
	    exists: boolean;
	
	    static createFrom(source: any = {}) {
	        return new RecentProject(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dir = source["dir"];
	        this.name = source["name"];
	        this.opened_at = source["opened_at"];
	        this.account = source["account"];
	        this.exists = source["exists"];
	    }
	}
	export class AccountProfile {
	    projects: RecentProject[];
	    days: ActivityDay[];
	    since: string;
	    unread: UnreadProject[];
	
	    static createFrom(source: any = {}) {
	        return new AccountProfile(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.projects = this.convertValues(source["projects"], RecentProject);
	        this.days = this.convertValues(source["days"], ActivityDay);
	        this.since = source["since"];
	        this.unread = this.convertValues(source["unread"], UnreadProject);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AccountState {
	    user?: account.User;
	    problem: string;
	
	    static createFrom(source: any = {}) {
	        return new AccountState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.user = this.convertValues(source["user"], account.User);
	        this.problem = source["problem"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class FileHash {
	    name: string;
	    sha256: string;
	    bytes: number;
	
	    static createFrom(source: any = {}) {
	        return new FileHash(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.sha256 = source["sha256"];
	        this.bytes = source["bytes"];
	    }
	}
	export class LayerSummary {
	    name: string;
	    title: string;
	    description: string;
	    geometry_column: string;
	    geometry_type: string;
	    srs: string;
	    primary_key: string;
	    columns: gpkg.Column[];
	    feature_count: number;
	    spatial_index: boolean;
	    problem: string;
	    points: boolean;
	
	    static createFrom(source: any = {}) {
	        return new LayerSummary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.title = source["title"];
	        this.description = source["description"];
	        this.geometry_column = source["geometry_column"];
	        this.geometry_type = source["geometry_type"];
	        this.srs = source["srs"];
	        this.primary_key = source["primary_key"];
	        this.columns = this.convertValues(source["columns"], gpkg.Column);
	        this.feature_count = source["feature_count"];
	        this.spatial_index = source["spatial_index"];
	        this.problem = source["problem"];
	        this.points = source["points"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class MunicipalitySearch {
	    matches: municipality.Municipality[];
	    reserved: boolean;
	
	    static createFrom(source: any = {}) {
	        return new MunicipalitySearch(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.matches = this.convertValues(source["matches"], municipality.Municipality);
	        this.reserved = source["reserved"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class NearRecord {
	    layer: string;
	    fid: number;
	    title: string;
	    meters: number;
	
	    static createFrom(source: any = {}) {
	        return new NearRecord(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.layer = source["layer"];
	        this.fid = source["fid"];
	        this.title = source["title"];
	        this.meters = source["meters"];
	    }
	}
	export class NewProject {
	    dir: string;
	    name: string;
	    source_path: string;
	
	    static createFrom(source: any = {}) {
	        return new NewProject(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dir = source["dir"];
	        this.name = source["name"];
	        this.source_path = source["source_path"];
	    }
	}
	export class NewVideoProject {
	    dir: string;
	    name: string;
	    road_path: string;
	    reserve_path: string;
	    boundaries_path: string;
	    export_dir: string;
	
	    static createFrom(source: any = {}) {
	        return new NewVideoProject(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dir = source["dir"];
	        this.name = source["name"];
	        this.road_path = source["road_path"];
	        this.reserve_path = source["reserve_path"];
	        this.boundaries_path = source["boundaries_path"];
	        this.export_dir = source["export_dir"];
	    }
	}
	export class ProjectState {
	    info: annotation.Info;
	    layers: gpkg.Layer[];
	    source_error: string;
	
	    static createFrom(source: any = {}) {
	        return new ProjectState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.info = this.convertValues(source["info"], annotation.Info);
	        this.layers = this.convertValues(source["layers"], gpkg.Layer);
	        this.source_error = source["source_error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class SampleState {
	    sample?: annotation.Sample;
	    fids: number[];
	    pace: annotation.Pace;
	
	    static createFrom(source: any = {}) {
	        return new SampleState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.sample = this.convertValues(source["sample"], annotation.Sample);
	        this.fids = source["fids"];
	        this.pace = this.convertValues(source["pace"], annotation.Pace);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SecondReadingMade {
	    dir: string;
	    name: string;
	    records: number;
	
	    static createFrom(source: any = {}) {
	        return new SecondReadingMade(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.dir = source["dir"];
	        this.name = source["name"];
	        this.records = source["records"];
	    }
	}
	export class SecondReadingSource {
	    records: number;
	    from_sample: boolean;
	
	    static createFrom(source: any = {}) {
	        return new SecondReadingSource(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.records = source["records"];
	        this.from_sample = source["from_sample"];
	    }
	}
	export class UnicefFiles {
	    road_path: string;
	    reserve_path: string;
	    boundaries_path: string;
	    export_dir: string;
	
	    static createFrom(source: any = {}) {
	        return new UnicefFiles(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.road_path = source["road_path"];
	        this.reserve_path = source["reserve_path"];
	        this.boundaries_path = source["boundaries_path"];
	        this.export_dir = source["export_dir"];
	    }
	}
	
	export class VideoRecords {
	    videos: annotation.VideoRow[];
	    sites: annotation.Site[];
	    frames: annotation.Frame[];
	
	    static createFrom(source: any = {}) {
	        return new VideoRecords(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.videos = this.convertValues(source["videos"], annotation.VideoRow);
	        this.sites = this.convertValues(source["sites"], annotation.Site);
	        this.frames = this.convertValues(source["frames"], annotation.Frame);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace municipality {
	
	export class Municipality {
	    code: string;
	    name: string;
	    state: string;
	
	    static createFrom(source: any = {}) {
	        return new Municipality(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.code = source["code"];
	        this.name = source["name"];
	        this.state = source["state"];
	    }
	}

}

export namespace videoframe {
	
	export class AnnotationStroke {
	    points: AnnotationPoint[];
	    radius: number;
	    erase: boolean;
	
	    static createFrom(source: any = {}) {
	        return new AnnotationStroke(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.points = this.convertValues(source["points"], AnnotationPoint);
	        this.radius = source["radius"];
	        this.erase = source["erase"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AnnotationPoint {
	    x: number;
	    y: number;
	
	    static createFrom(source: any = {}) {
	        return new AnnotationPoint(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.x = source["x"];
	        this.y = source["y"];
	    }
	}
	export class AnnotationShape {
	    kind: string;
	    points?: AnnotationPoint[];
	    x: number;
	    y: number;
	    width: number;
	    height: number;
	    strokes?: AnnotationStroke[];
	
	    static createFrom(source: any = {}) {
	        return new AnnotationShape(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	        this.points = this.convertValues(source["points"], AnnotationPoint);
	        this.x = source["x"];
	        this.y = source["y"];
	        this.width = source["width"];
	        this.height = source["height"];
	        this.strokes = this.convertValues(source["strokes"], AnnotationStroke);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AnnotationInstance {
	    id: number;
	    classKey: string;
	    vehicleStatus?: string;
	    difficulty?: string;
	    interventions?: string[];
	    recoveryVehicleId?: number;
	    shape: AnnotationShape;
	
	    static createFrom(source: any = {}) {
	        return new AnnotationInstance(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.classKey = source["classKey"];
	        this.vehicleStatus = source["vehicleStatus"];
	        this.difficulty = source["difficulty"];
	        this.interventions = source["interventions"];
	        this.recoveryVehicleId = source["recoveryVehicleId"];
	        this.shape = this.convertValues(source["shape"], AnnotationShape);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class AnnotationSet {
	    version: number;
	    instances: AnnotationInstance[];
	
	    static createFrom(source: any = {}) {
	        return new AnnotationSet(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.instances = this.convertValues(source["instances"], AnnotationInstance);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	export class GradeCount {
	    grade: string;
	    count?: number;
	
	    static createFrom(source: any = {}) {
	        return new GradeCount(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.grade = source["grade"];
	        this.count = source["count"];
	    }
	}
	export class VehicleCount {
	    kind: string;
	    count?: number;
	    difficulty?: GradeCount[];
	
	    static createFrom(source: any = {}) {
	        return new VehicleCount(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	        this.count = source["count"];
	        this.difficulty = this.convertValues(source["difficulty"], GradeCount);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Place {
	    precision: string;
	    km?: number;
	    km_reference: string;
	    stretch_from: string;
	    stretch_to: string;
	    lon?: number;
	    lat?: number;
	    municipalities: string[];
	
	    static createFrom(source: any = {}) {
	        return new Place(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.precision = source["precision"];
	        this.km = source["km"];
	        this.km_reference = source["km_reference"];
	        this.stretch_from = source["stretch_from"];
	        this.stretch_to = source["stretch_to"];
	        this.lon = source["lon"];
	        this.lat = source["lat"];
	        this.municipalities = source["municipalities"];
	    }
	}
	export class Answer {
	    recorded_date: string;
	    recorded_time: string;
	    date_source: string;
	    place: Place;
	    mechanism: string;
	    surface: string;
	    standing_water: string;
	    rut_depth: string;
	    vehicles_stuck: VehicleCount[];
	    vehicles_passing: VehicleCount[];
	    interventions: string[];
	    not_visible: string;
	    observations: string;
	    annotations?: AnnotationSet;
	
	    static createFrom(source: any = {}) {
	        return new Answer(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.recorded_date = source["recorded_date"];
	        this.recorded_time = source["recorded_time"];
	        this.date_source = source["date_source"];
	        this.place = this.convertValues(source["place"], Place);
	        this.mechanism = source["mechanism"];
	        this.surface = source["surface"];
	        this.standing_water = source["standing_water"];
	        this.rut_depth = source["rut_depth"];
	        this.vehicles_stuck = this.convertValues(source["vehicles_stuck"], VehicleCount);
	        this.vehicles_passing = this.convertValues(source["vehicles_passing"], VehicleCount);
	        this.interventions = source["interventions"];
	        this.not_visible = source["not_visible"];
	        this.observations = source["observations"];
	        this.annotations = this.convertValues(source["annotations"], AnnotationSet);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class Option {
	    id: string;
	    label: string;
	
	    static createFrom(source: any = {}) {
	        return new Option(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.label = source["label"];
	    }
	}
	export class Lists {
	    platforms: Option[];
	    date_sources: Option[];
	    precisions: Option[];
	    km_references: Option[];
	    mechanisms: Option[];
	    surfaces: Option[];
	    standing_water: Option[];
	    rut_depths: Option[];
	    vehicles: Option[];
	    interventions: Option[];
	    difficulty: Option[];
	
	    static createFrom(source: any = {}) {
	        return new Lists(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.platforms = this.convertValues(source["platforms"], Option);
	        this.date_sources = this.convertValues(source["date_sources"], Option);
	        this.precisions = this.convertValues(source["precisions"], Option);
	        this.km_references = this.convertValues(source["km_references"], Option);
	        this.mechanisms = this.convertValues(source["mechanisms"], Option);
	        this.surfaces = this.convertValues(source["surfaces"], Option);
	        this.standing_water = this.convertValues(source["standing_water"], Option);
	        this.rut_depths = this.convertValues(source["rut_depths"], Option);
	        this.vehicles = this.convertValues(source["vehicles"], Option);
	        this.interventions = this.convertValues(source["interventions"], Option);
	        this.difficulty = this.convertValues(source["difficulty"], Option);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	
	export class Resolved {
	    precision: string;
	    km?: number;
	    km_reference: string;
	    stretch_from: string;
	    stretch_to: string;
	    lon?: number;
	    lat?: number;
	    municipalities: string[];
	    found: municipality.Municipality[];
	    outside_boundaries: boolean;
	    road_km?: number;
	    road_distance_km?: number;
	
	    static createFrom(source: any = {}) {
	        return new Resolved(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.precision = source["precision"];
	        this.km = source["km"];
	        this.km_reference = source["km_reference"];
	        this.stretch_from = source["stretch_from"];
	        this.stretch_to = source["stretch_to"];
	        this.lon = source["lon"];
	        this.lat = source["lat"];
	        this.municipalities = source["municipalities"];
	        this.found = this.convertValues(source["found"], municipality.Municipality);
	        this.outside_boundaries = source["outside_boundaries"];
	        this.road_km = source["road_km"];
	        this.road_distance_km = source["road_distance_km"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class TestPeriod {
	    in_test: boolean;
	    reason: string;
	
	    static createFrom(source: any = {}) {
	        return new TestPeriod(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.in_test = source["in_test"];
	        this.reason = source["reason"];
	    }
	}
	
	export class Video {
	    url: string;
	    platform: string;
	    published_as_shown: string;
	    published_date: string;
	    file_sha256: string;
	    file_bytes?: number;
	
	    static createFrom(source: any = {}) {
	        return new Video(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.url = source["url"];
	        this.platform = source["platform"];
	        this.published_as_shown = source["published_as_shown"];
	        this.published_date = source["published_date"];
	        this.file_sha256 = source["file_sha256"];
	        this.file_bytes = source["file_bytes"];
	    }
	}

}

